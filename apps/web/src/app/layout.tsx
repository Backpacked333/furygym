import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";

/** Archivo at 80% width, for names and numbers. The iPhone app bundles the same cut as "Fury Display". */
const archivo = localFont({
  variable: "--font-archivo",
  display: "swap",
  src: [
    { path: "./fonts/archivo-condensed-normal.woff2", weight: "600 900", style: "normal" },
    { path: "./fonts/archivo-condensed-italic.woff2", weight: "600 900", style: "italic" },
  ],
});

export const metadata: Metadata = {
  title: { default: "Fury Co. Athletics", template: "%s · Fury Co. Athletics" },
  description: "Training, classes and programs from Fury Co. Athletics.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`h-full ${archivo.variable}`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
