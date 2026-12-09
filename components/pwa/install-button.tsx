"use client";

import { useState } from "react";
import { Download } from "lucide-react";

import { IosInstallDialog } from "@/components/pwa/ios-install-dialog";
import { promptInstall, useInstallMode } from "@/components/pwa/use-install";
import { Button } from "@/components/ui/button";

/** Hidden when the app is already installed or the browser can't install it. */
export function InstallButton() {
  const mode = useInstallMode();
  const [iosOpen, setIosOpen] = useState(false);
  if (!mode) return null;

  return (
    <>
      <Button
        variant="outline"
        aria-label="Install app"
        className="h-9 rounded-lg px-2.5 sm:px-3"
        onClick={() => (mode === "ios" ? setIosOpen(true) : void promptInstall())}
      >
        <Download />
        <span className="hidden lg:inline">Install app</span>
      </Button>
      <IosInstallDialog open={iosOpen} onOpenChange={setIosOpen} />
    </>
  );
}
