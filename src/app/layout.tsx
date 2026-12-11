import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Sound & Style | Shop your sound",
  description: "Turn the artists you play most into a curated clothing edit.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
