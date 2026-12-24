"use client";

import { useEffect } from "react";
import liff from "@line/liff";

export default function LiffRedirectHandler() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const hasLiffCallback = params.has("code") || params.has("liff.state") || params.has("liffClientId");
    if (!hasLiffCallback) return;

    const liffId = process.env.NEXT_PUBLIC_LINE_LIFF_ID;
    if (!liffId) return;

    liff.init({ liffId })
      .then(() => {
        const returnTo = sessionStorage.getItem("liff_return_to");
        if (returnTo && returnTo.startsWith("/")) {
          sessionStorage.removeItem("liff_return_to");
          window.location.replace(returnTo);
        }
      })
      .catch((err) => {
        console.error("[LIFF_CALLBACK_INIT_ERROR]", err);
      });
  }, []);

  return null;
}
