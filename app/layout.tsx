export const metadata = {
  title: "RO Brewing Profit Calculator",
  description: "Calculate pre-renewal brewing profitability for Ragnarok Online.",
};

import "./globals.css";
import React from "react";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <div className="container">
          <header className="header">
            <h1>RO Brewing Profit Calculator</h1>
            <p className="subtitle">Pre-renewal focused. Edit recipes, prices, success rate — with live formula breakdown.</p>
          </header>
          <main>{children}</main>
          <footer className="footer">Built with Next.js • Local-only calculations</footer>
        </div>
      </body>
    </html>
  );
}
