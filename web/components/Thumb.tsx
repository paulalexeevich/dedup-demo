"use client";
import { useEffect, useState } from "react";

/** Product image thumbnail; click to enlarge. Falls back to a neutral placeholder when missing or broken. */
export default function Thumb({ src, alt, size = 56 }: { src?: string; alt: string; size?: number }) {
	const [open, setOpen] = useState(false);
	const [broken, setBroken] = useState(false);
	useEffect(() => { setBroken(false); }, [src]);
	useEffect(() => {
		if (!open) return;
		const h = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
		window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
	}, [open]);
	if (!src || broken) return <div className="thumb empty" style={{ width: size, height: size }} title="No image">no image</div>;
	return (
		<>
			{/* eslint-disable-next-line @next/next/no-img-element */}
			<img className="thumb" src={src} alt={alt} width={size} height={size} loading="lazy" referrerPolicy="no-referrer"
				onError={() => setBroken(true)} onClick={(e) => { e.stopPropagation(); setOpen(true); }} style={{ width: size, height: size }} />
			{open && (
				<div className="lightbox" onClick={(e) => { e.stopPropagation(); setOpen(false); }} role="dialog" aria-label={alt}>
					{/* eslint-disable-next-line @next/next/no-img-element */}
					<img src={src} alt={alt} referrerPolicy="no-referrer" />
					<div className="cap">{alt}</div>
				</div>
			)}
		</>
	);
}
