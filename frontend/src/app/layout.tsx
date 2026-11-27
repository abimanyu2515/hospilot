import { ClerkProvider } from "@clerk/nextjs";
import type { Metadata } from "next";
import { Bricolage_Grotesque, Public_Sans } from "next/font/google";
import "./globals.css";

// Display: claim numbers, amounts, page headline. See design.md "Type".
const display = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["opsz", "wdth"],
});

// Text: everything else. Built for US government forms.
const text = Public_Sans({
  variable: "--font-public-sans",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ClearClaim | Claims review",
  description:
    "Demo workspace for AI-assisted health-insurance claims review. Synthetic data only.",
};

// Clerk's components follow ClearClaim's tokens (design.md "Color").
const clerkAppearance = {
  variables: {
    colorPrimary: "#2541b2",
    colorForeground: "#1a2238",
    colorMutedForeground: "#5b6478",
    colorDanger: "#9e1f4f",
    fontFamily: "var(--font-public-sans), system-ui, sans-serif",
    borderRadius: "0.5rem",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${display.variable} ${text.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <ClerkProvider appearance={clerkAppearance}>{children}</ClerkProvider>
      </body>
    </html>
  );
}