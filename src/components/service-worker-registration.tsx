"use client";

import { useEffect } from "react";

export function ServiceWorkerRegistration() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      let reloadingAfterWorkerUpdate = false;

      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (reloadingAfterWorkerUpdate) {
          return;
        }

        reloadingAfterWorkerUpdate = true;
        window.location.reload();
      });

      void navigator.serviceWorker
        .register("/sw.js?v=8", {
          scope: "/",
          updateViaCache: "none",
        })
        .then((registration) => registration.update());
    }
  }, []);

  return null;
}
