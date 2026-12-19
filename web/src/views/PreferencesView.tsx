import type { JSX } from "preact";
import { useState } from "preact/hooks";

import { CHOOSE_URL, HELPER_HREF, USERSCRIPT_FILE } from "@/bookmarklet";
import { Button } from "@/components/Button";
import "@/views/PreferencesView.css";

/** Preferences placeholder until #15 lands, plus the Kraken booking helper. */
export function PreferencesView(): JSX.Element {
  return (
    <section class="placeholder">
      <h1>Preferences</h1>
      <p>What searinks shows when you open it.</p>
      <BookingHelper />
    </section>
  );
}

/** How to install the helper that finishes Kraken bookings on DaySmart's checkout page. */
function BookingHelper(): JSX.Element {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(HELPER_HREF);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  };
  return (
    <div class="helper">
      <h2>Kraken booking helper</h2>
      <p>
        At Kraken, Add puts sessions in your searinks cart, and Check out opens DaySmart. There, this bookmark adds
        them to your DaySmart cart, picks who's going and uses a prepaid pass where you have one.
      </p>
      <h3>Automatic: userscript</h3>
      <p>
        With a userscript extension, the helper runs by itself when you check out. On iPhone and iPad, install the free{" "}
        <a href="https://github.com/quoid/userscripts" target="_blank" rel="noopener">
          Userscripts
        </a>{" "}
        app and turn it on in Safari's extensions; on a computer, use Tampermonkey or Violentmonkey. Then open{" "}
        <a class="helper-link" href={import.meta.env.BASE_URL + USERSCRIPT_FILE} target="_blank" rel="noopener">
          the helper script
        </a>{" "}
        and install it from the extension (on iPhone, tap the extension's icon in the address bar).
      </p>
      <h3>By hand: bookmark</h3>
      <ol>
        <li>
          On a computer, drag this to your bookmarks bar:{" "}
          <a class="helper-link" href={HELPER_HREF} onClick={(e) => e.preventDefault()}>
            Kraken helper
          </a>
        </li>
        <li>
          On a phone, copy the code, bookmark any page, then edit that bookmark and paste the code in as its address.{" "}
          <Button variant="text" onClick={copy}>
            Copy code
          </Button>
          {copied === "yes" && <span class="muted"> Copied.</span>}
          {copied === "failed" && <span class="muted"> Couldn't copy; long-press the link above instead.</span>}
        </li>
        <li>
          After Check out, log in to DaySmart if it asks, then tap the bookmark.
        </li>
      </ol>
      <h3>Who's going</h3>
      <p>
        The first time, the helper lists the people on your DaySmart account and asks who's going. Tick “Always book
        for this person” to skip the question next time; to pick someone else later,{" "}
        <a href={CHOOSE_URL} target="_blank" rel="noopener">
          choose again on DaySmart
        </a>
        .
      </p>
      <p class="muted">You still check and pay on DaySmart yourself.</p>
    </div>
  );
}
