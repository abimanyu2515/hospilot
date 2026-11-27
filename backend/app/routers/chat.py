"""Claim specific copilot chat, with private saved history and checked citations."""

import json
import uuid
from collections.abc import Iterator
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import AuthenticatedUser, require_user
from app.chat.context import build_claim_context
from app.chat.service import ChatAnswer, answer_question
from app.db import get_session
from app.extraction.llm import LLMAvailability, LLMError, get_llm
from app.extraction.service import now
from app.models import ChatConversation, ChatMessage
from app.routers.claims import KNOWN_CLAIMS
from app.schemas import ChatHistoryResponse, ChatMessageOut, ChatQuestionIn

router = APIRouter(prefix="/claims/{claim_number}/chat", tags=["chat"])

DbSession = Annotated[Session, Depends(get_session)]
CurrentUser = Annotated[AuthenticatedUser, Depends(require_user)]
_MAX_MESSAGES = 100
_DEFAULT_MESSAGES = 50
_MAX_QUESTION_LENGTH = 2000
_INSUFFICIENT_ANSWER = (
    "I can't find enough support in this claim's available evidence to answer that. "
    "Try asking about a listed document, finding, policy clause, or recorded claim event."
)


def _check_claim(claim_number: str) -> str:
    if claim_number not in KNOWN_CLAIMS:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            f"There's no claim {claim_number}. Choose another claim.",
        )
    return claim_number


def _conversation(session: Session, claim_number: str, reviewer_id: str) -> ChatConversation | None:
    return session.scalar(
        select(ChatConversation).where(
            ChatConversation.claim_number == claim_number,
            ChatConversation.reviewer_id == reviewer_id,
        )
    )


def _event(name: str, data: object) -> str:
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


def _stream_answer(
    answer: ChatAnswer,
    conversation_id: uuid.UUID,
    message_id: uuid.UUID,
    created_at: str,
) -> Iterator[str]:
    citations = [citation.model_dump(mode="json") for citation in answer.citations]
    yield _event("citations", citations)
    content = answer.answer
    for start in range(0, len(content), 48):
        yield _event("delta", {"text": content[start : start + 48]})
    for suggestion in answer.suggestions:
        yield _event("suggestion", {"text": suggestion})
    yield _event(
        "complete",
        {
            "conversation_id": str(conversation_id),
            "message_id": str(message_id),
            "created_at": created_at,
        },
    )


def _save_pair(
    session: Session,
    claim_number: str,
    reviewer_id: str,
    question: str,
    answer: ChatAnswer,
) -> tuple[uuid.UUID, uuid.UUID, str]:
    conversation = _conversation(session, claim_number, reviewer_id)
    if conversation is None:
        conversation = ChatConversation(
            id=uuid.uuid4(),
            claim_number=claim_number,
            reviewer_id=reviewer_id,
            created_at=now(),
            updated_at=now(),
        )
        session.add(conversation)

    user_message = ChatMessage(
        conversation_id=conversation.id,
        role="user",
        content=question,
        citations=[],
        suggestions=[],
        created_at=now(),
    )
    assistant_message = ChatMessage(
        conversation_id=conversation.id,
        role="assistant",
        content=answer.answer,
        citations=[citation.model_dump(mode="json") for citation in answer.citations],
        suggestions=answer.suggestions,
        created_at=now(),
    )
    conversation.updated_at = assistant_message.created_at
    session.add_all([user_message, assistant_message])
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        conversation = _conversation(session, claim_number, reviewer_id)
        if conversation is None:
            raise
        user_message = ChatMessage(
            conversation_id=conversation.id,
            role="user",
            content=question,
            citations=[],
            suggestions=[],
            created_at=now(),
        )
        assistant_message = ChatMessage(
            conversation_id=conversation.id,
            role="assistant",
            content=answer.answer,
            citations=[citation.model_dump(mode="json") for citation in answer.citations],
            suggestions=answer.suggestions,
            created_at=now(),
        )
        conversation.updated_at = assistant_message.created_at
        session.add_all([user_message, assistant_message])
        session.commit()
    return conversation.id, assistant_message.id, assistant_message.created_at.isoformat()


@router.get("", response_model=ChatHistoryResponse, summary="Load the current reviewer's chat")
def get_chat_history(
    claim_number: Annotated[str, Depends(_check_claim)],
    session: DbSession,
    user: CurrentUser,
    limit: Annotated[int, Query(ge=1, le=_MAX_MESSAGES)] = _DEFAULT_MESSAGES,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> ChatHistoryResponse:
    conversation = _conversation(session, claim_number, user.user_id)
    if conversation is None:
        return ChatHistoryResponse(conversation_id=None, messages=[], total=0, has_more=False)

    base = select(ChatMessage).where(ChatMessage.conversation_id == conversation.id)
    total = session.scalar(select(func.count()).select_from(base.subquery())) or 0
    rows = session.scalars(
        base.order_by(ChatMessage.created_at.desc(), ChatMessage.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return ChatHistoryResponse(
        conversation_id=conversation.id,
        messages=[ChatMessageOut.model_validate(row) for row in reversed(rows)],
        total=total,
        has_more=offset + len(rows) < total,
    )


@router.post(
    "",
    response_class=StreamingResponse,
    summary="Ask a question about a claim and stream its validated answer",
)
def post_chat_message(
    claim_number: Annotated[str, Depends(_check_claim)],
    body: ChatQuestionIn,
    session: DbSession,
    user: CurrentUser,
    llm: Annotated[LLMAvailability, Depends(get_llm)],
) -> StreamingResponse:
    question = " ".join(body.message.split())
    if not question:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Enter a question about this claim before sending.",
        )
    if len(question) > _MAX_QUESTION_LENGTH:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"Keep the question under {_MAX_QUESTION_LENGTH} characters.",
        )

    context = build_claim_context(session, claim_number, user.user_id)
    try:
        answer = answer_question(context, question, llm)
    except LLMError as exc:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(exc)) from exc

    conversation_id, message_id, created_at = _save_pair(
        session, claim_number, user.user_id, question, answer
    )
    return StreamingResponse(
        _stream_answer(answer, conversation_id, message_id, created_at),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.delete(
    "",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete the current reviewer's chat history for a claim",
)
def delete_chat_history(
    claim_number: Annotated[str, Depends(_check_claim)],
    session: DbSession,
    user: CurrentUser,
) -> Response:
    conversation = _conversation(session, claim_number, user.user_id)
    if conversation is not None:
        session.query(ChatMessage).filter(ChatMessage.conversation_id == conversation.id).delete(
            synchronize_session=False
        )
        session.delete(conversation)
        session.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
