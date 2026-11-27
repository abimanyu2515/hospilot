"""Synthetic claim details that are currently held by the reviewer workspace."""

SEED_FIELDS: dict[str, tuple[tuple, ...]] = {
    "DEMO-0001": (
        ("Date of service", "Sep 14, 2026", "bill", "Itemized bill", 1, "line 1", 0.99),
        ("Procedure code", "99213", "bill", "Itemized bill", 1, "line 1", 0.98),
        ("Diagnosis code", "J06.9", "note", "Visit summary", 1, "assessment", 0.94),
        ("Billed amount", "$145.00", "bill", "Itemized bill", 1, "total", 0.99),
        ("Rendering provider", "Example Family Clinic", "bill", "Itemized bill", 1, "header", 0.97),
    ),
    "DEMO-0002": (
        ("Date of service", "Sep 22, 2026", "bill", "Itemized bill", 1, "line 1", 0.99),
        ("Procedure code", "72148", "bill", "Itemized bill", 1, "line 1", 0.97),
        (
            "Diagnosis code",
            "M54.50",
            "referral",
            "Imaging referral",
            1,
            "reason for referral",
            0.93,
        ),
        (
            "Conservative treatment before imaging",
            "3 weeks of physical therapy",
            "referral",
            "Imaging referral",
            1,
            "history",
            0.72,
        ),
        (
            "Prior authorization number",
            "Not found",
            "bill",
            "Itemized bill",
            1,
            "authorization box",
            0.88,
        ),
        ("Billed amount", "$1,280.00", "bill", "Itemized bill", 1, "total", 0.99),
    ),
    "DEMO-0003": (
        ("Date of service", "Oct 3, 2026", "bill", "Itemized bill", 1, "line 1", 0.99),
        ("Procedure code", "97110", "bill", "Itemized bill", 1, "line 1", 0.96),
        ("Diagnosis code", "S83.511A", "rx", "Physical therapy prescription", 1, "diagnosis", 0.91),
        ("Visits prescribed", "12", "rx", "Physical therapy prescription", 1, "plan", 0.86),
        ("Visits used this year", "Unknown", "bill", "Itemized bill", 1, "visit count", 0.40),
    ),
    "DEMO-0004": (
        (
            "Admission type",
            "Emergency",
            "discharge",
            "Discharge summary",
            1,
            "admission details",
            0.98,
        ),
        (
            "Admitted / discharged",
            "Aug 30 to Sep 1, 2026",
            "discharge",
            "Discharge summary",
            1,
            "dates",
            0.97,
        ),
        ("Procedure code", "44970", "bill", "Itemized hospital bill", 2, "line 14", 0.96),
        (
            "Diagnosis code",
            "K35.80",
            "discharge",
            "Discharge summary",
            1,
            "principal diagnosis",
            0.95,
        ),
        (
            "Venipuncture lines",
            "2 on Aug 30",
            "bill",
            "Itemized hospital bill",
            3,
            "lines 22–23",
            0.90,
        ),
        ("Billed amount", "$18,420.00", "bill", "Itemized hospital bill", 4, "total", 0.99),
    ),
    "DEMO-0005": (
        ("Date of service", "Sep 5, 2026", "bill", "Itemized bill", 1, "line 1", 0.99),
        ("Procedure code", "17000", "bill", "Itemized bill", 1, "line 1", 0.97),
        ("Diagnosis code", "L57.0", "note", "Visit note", 1, "assessment", 0.95),
        (
            "Place of service",
            "Office, scheduled visit",
            "note",
            "Visit note",
            1,
            "visit type",
            0.92,
        ),
    ),
    "DEMO-0006": (
        ("Date of service", "Oct 11, 2026", "bill", "Itemized bill", 1, "line 1", 0.99),
        ("Procedure code", "93306", "bill", "Itemized bill", 1, "line 1", 0.97),
        ("Diagnosis code", "I48.91", "note", "Cardiology visit note", 2, "assessment", 0.92),
        (
            "Previous echocardiogram",
            "Jul 2, 2026 (claims history)",
            "note",
            "Cardiology visit note",
            1,
            "history",
            0.81,
        ),
        (
            "Change in clinical status",
            "New irregular heartbeat noted",
            "note",
            "Cardiology visit note",
            2,
            "findings",
            0.68,
        ),
    ),
    "DEMO-0007": (
        ("Date of service", "Oct 28, 2026", "bill", "Itemized bill", 1, "line 1", 0.99),
        ("Procedure code", "12002", "bill", "Itemized bill", 1, "line 2", 0.95),
        ("Diagnosis code", "S61.411A", "bill", "Itemized bill", 1, "diagnosis box", 0.90),
        ("Billed amount", "$389.00", "bill", "Itemized bill", 1, "total", 0.99),
    ),
    "DEMO-0008": (
        ("Date of service", "Oct 19, 2026", "bill", "Itemized bill", 1, "line 1", 0.99),
        ("Procedure code", "29881", "bill", "Itemized bill", 1, "line 1", 0.96),
        ("Diagnosis code", "M23.221", "op", "Operative note", 1, "pre-operative diagnosis", 0.93),
        (
            "Prior authorization",
            "PA-DEMO-4471, valid Sep 1 to Sep 30, 2026",
            "bill",
            "Itemized bill",
            1,
            "authorization box",
            0.94,
        ),
        ("Implant supply charge", "$1,150.00", "bill", "Itemized bill", 2, "line 9", 0.89),
    ),
}

SEED_REVIEW: dict[str, dict[str, str]] = {
    "DEMO-0003": {
        "reviewer": "Marcus Osei",
        "action": "Requested progress notes from the provider.",
        "rationale": (
            "The 2026 visit count isn't in the records. Need the plan of care and progress "
            "notes to check the 20-visit limit."
        ),
        "at": "2026-11-18T11:05:00Z",
    },
    "DEMO-0004": {
        "reviewer": "Priya Nair",
        "action": "Approved the claim.",
        "rationale": (
            "Emergency appendectomy with admission documented in the discharge summary. The two "
            "venipuncture lines match two separate draws."
        ),
        "at": "2026-11-10T15:30:00Z",
    },
    "DEMO-0005": {
        "reviewer": "Marcus Osei",
        "action": "Rejected the claim.",
        "rationale": (
            "Provider was out of network on the date of service and the visit was not an "
            "emergency (section 9.2(a)). The member can appeal with a network exception request."
        ),
        "at": "2026-10-02T13:15:00Z",
    },
    "DEMO-0008": {
        "reviewer": "Dana Whitfield",
        "action": "Requested an updated authorization from the provider.",
        "rationale": (
            "Prior authorization PA-DEMO-4471 expired before the surgery date. Need an updated "
            "or retroactive authorization, and the implant invoice."
        ),
        "at": "2026-11-21T14:50:00Z",
    },
}

SEED_DETAILS: dict[str, dict] = {
    "DEMO-0001": {
        "owner": None,
        "pending_action": "Assign a reviewer",
        "delay": "The claim is waiting in the review queue. Nothing is needed from the member.",
        "updated_at": "2026-11-24T09:12:00Z",
        "events": [
            (
                "2026-11-20T14:05:00Z",
                "provider",
                "Example Family Clinic",
                "Submitted the claim with 2 documents.",
            ),
            (
                "2026-11-20T14:06:00Z",
                "automation",
                "Document extraction",
                "Read 5 fields from the bill and visit summary.",
            ),
            ("2026-11-24T09:12:00Z", "automation", "Policy checks", "Ran 2 checks. Both passed."),
        ],
        "flags": [],
    },
    "DEMO-0002": {
        "owner": "Priya Nair, Claims reviewer",
        "pending_action": "Confirm prior authorization",
        "delay": "The plan needs pre-approval for this kind of MRI, and it has not been found yet.",
        "updated_at": "2026-11-25T16:40:00Z",
        "events": [
            (
                "2026-11-12T10:20:00Z",
                "provider",
                "Sample Imaging Center",
                "Submitted the claim with 3 documents.",
            ),
            (
                "2026-11-12T10:22:00Z",
                "automation",
                "Document extraction",
                "Read 6 fields. 1 has medium confidence.",
            ),
            ("2026-11-12T10:23:00Z", "automation", "Policy checks", "Ran 3 checks. 2 need review."),
            ("2026-11-25T16:40:00Z", "reviewer", "Priya Nair", "Took ownership of the claim."),
        ],
        "flags": [
            (
                "Prior authorization record",
                "MRI requires authorization before the date of service. None was submitted.",
                "automated",
                None,
                None,
            ),
            (
                "Charge above the demo plan's usual range",
                "$1,280.00 billed for 72148. Synthetic reference range for this plan: "
                "$450 to $900.",
                "automated",
                "bill",
                1,
            ),
        ],
    },
    "DEMO-0003": {
        "owner": "Marcus Osei, Claims reviewer",
        "pending_action": "Waiting on therapy progress notes",
        "delay": "The visit count for this year cannot be confirmed until the notes arrive.",
        "updated_at": "2026-11-18T11:05:00Z",
        "events": [
            (
                "2026-11-10T08:45:00Z",
                "provider",
                "Placeholder Physical Therapy",
                "Submitted the claim with 2 documents.",
            ),
            (
                "2026-11-10T08:47:00Z",
                "automation",
                "Document extraction",
                "Read 5 fields. 1 has low confidence.",
            ),
            (
                "2026-11-10T08:48:00Z",
                "automation",
                "Policy checks",
                "Ran 2 checks. 1 needs review.",
            ),
        ],
        "flags": [
            (
                "Therapy progress notes",
                "Needed to confirm the visit count against the 20-visit yearly limit.",
                "automated",
                None,
                None,
            ),
        ],
    },
    "DEMO-0004": {
        "owner": "Priya Nair, Claims reviewer",
        "pending_action": "No action needed",
        "delay": None,
        "updated_at": "2026-11-10T15:30:00Z",
        "events": [
            (
                "2026-09-15T12:00:00Z",
                "provider",
                "Example General Hospital",
                "Submitted the claim with 3 documents.",
            ),
            ("2026-09-15T12:03:00Z", "automation", "Document extraction", "Read 6 fields."),
            (
                "2026-09-15T12:04:00Z",
                "automation",
                "Policy checks",
                "Ran 3 checks. All passed. Flagged 1 possible duplicate line.",
            ),
        ],
        "flags": [
            (
                "Possible duplicate line",
                "Venipuncture is billed twice on Aug 30.",
                "automated",
                "bill",
                3,
            ),
        ],
    },
    "DEMO-0005": {
        "owner": "Marcus Osei, Claims reviewer",
        "pending_action": "No action needed",
        "delay": None,
        "updated_at": "2026-10-02T13:15:00Z",
        "events": [
            (
                "2026-09-12T09:30:00Z",
                "provider",
                "Demo Dermatology Group",
                "Submitted the claim with 2 documents.",
            ),
            (
                "2026-09-12T09:32:00Z",
                "automation",
                "Policy checks",
                "Ran 2 checks. 1 needs review.",
            ),
        ],
        "flags": [],
    },
    "DEMO-0006": {
        "owner": "Dana Whitfield, Clinical reviewer",
        "pending_action": "Review repeat echocardiogram",
        "delay": "A second scan within 12 months needs a medical review before a decision.",
        "updated_at": "2026-11-26T10:05:00Z",
        "events": [
            (
                "2026-11-02T15:10:00Z",
                "provider",
                "Sample Cardiology Associates",
                "Submitted the claim with 3 documents.",
            ),
            (
                "2026-11-02T15:13:00Z",
                "automation",
                "Document extraction",
                "Read 5 fields. 1 has low confidence.",
            ),
            (
                "2026-11-02T15:14:00Z",
                "automation",
                "Policy checks",
                "Ran 2 checks. 1 needs review.",
            ),
            (
                "2026-11-26T10:05:00Z",
                "reviewer",
                "Dana Whitfield",
                "Took ownership for clinical review.",
            ),
        ],
        "flags": [
            (
                "Repeat service within 12 months",
                "Same procedure billed on Jul 2, 2026 for this member.",
                "automated",
                "bill",
                1,
            ),
        ],
    },
    "DEMO-0007": {
        "owner": None,
        "pending_action": "Assign a reviewer",
        "delay": "The visit notes are needed to confirm the size of the repair.",
        "updated_at": "2026-11-26T18:20:00Z",
        "events": [
            (
                "2026-11-26T18:15:00Z",
                "provider",
                "Example Urgent Care",
                "Submitted the claim with 1 document.",
            ),
            ("2026-11-26T18:17:00Z", "automation", "Document extraction", "Read 4 fields."),
            (
                "2026-11-26T18:20:00Z",
                "automation",
                "Policy checks",
                "Ran 2 checks. Both passed. Flagged 1 missing document.",
            ),
        ],
        "flags": [
            (
                "Visit note",
                "Needed to confirm the wound length, which determines the repair code billed.",
                "automated",
                None,
                None,
            ),
        ],
    },
    "DEMO-0008": {
        "owner": "Dana Whitfield, Clinical reviewer",
        "pending_action": "Waiting on updated authorization",
        "delay": "The authorization on file ended before the surgery date.",
        "updated_at": "2026-11-21T14:50:00Z",
        "events": [
            (
                "2026-11-04T11:00:00Z",
                "provider",
                "Placeholder Orthopedic Surgery Center",
                "Submitted the claim with 4 documents.",
            ),
            ("2026-11-04T11:03:00Z", "automation", "Document extraction", "Read 5 fields."),
            (
                "2026-11-04T11:04:00Z",
                "automation",
                "Policy checks",
                "Ran 2 checks. 1 needs review. Flagged 1 billing anomaly.",
            ),
        ],
        "flags": [
            (
                "Updated prior authorization",
                "The authorization on file expired before the date of surgery.",
                "automated",
                None,
                None,
            ),
            (
                "Supply charge without an invoice",
                "Implant supply billed at $1,150.00 with no manufacturer invoice attached.",
                "automated",
                "bill",
                2,
            ),
        ],
    },
}
