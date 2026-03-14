import type { Metadata } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "East London Property Price Prophet",
  description: "Guess the asking price of East London properties and climb the leaderboard."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
