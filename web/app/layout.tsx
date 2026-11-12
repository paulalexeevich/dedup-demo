import type { Metadata } from "next";
import "./globals.css";
import { Suspense } from "react";
import Nav from "@/components/Nav";

export const metadata: Metadata = { title: "Dedup Review", description: "Human validation for the product de-duplication agent" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
	return (
		<html lang="en"><body>
			<Suspense fallback={null}><Nav /></Suspense>
			<main>{children}</main>
		</body></html>
	);
}
