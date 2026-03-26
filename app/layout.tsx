import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Air Draw — Hand Tracking",
  description: "Draw in the air with your webcam",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
