"use client";

import { useRef } from "react";

/** Item thumbnail; click it to see the photo large. Escape, the ✕ or a click outside closes it. */
export default function PhotoPopup({ src, title }: { src: string; title: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button type="button" className="photo-btn" onClick={() => dialog.current?.showModal()} aria-label={`Show photo of ${title}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- remote photos from eBay / Mercari / Yahoo, any size */}
        <img className="board-photo" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
      </button>
      <dialog
        ref={dialog}
        className="photo-pop"
        aria-label={title}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close(); // click on the backdrop
        }}
      >
        <button type="button" className="photo-close" onClick={() => dialog.current?.close()} aria-label="Close">
          ✕
        </button>
        {/* eslint-disable-next-line @next/next/no-img-element -- same remote photo, shown large */}
        <img src={src} alt={title} referrerPolicy="no-referrer" />
        <p>{title}</p>
      </dialog>
    </>
  );
}
