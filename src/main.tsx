import { Analytics } from "@vercel/analytics/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { removeStorage } from "./browserStorage";
import { CrashScreen } from "./components/CrashScreen";
import { watchForErrors } from "./errorReporting";
import { isOldSaveKey } from "./game/progress";
import "./app.css";

watchForErrors();
// Nothing reads these since the launch numbers started over.
removeStorage(isOldSaveKey);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <CrashScreen>
      <App />
    </CrashScreen>
    {/* Page views, referrers, countries and devices, in the Vercel dashboard; no cookies. */}
    <Analytics mode={import.meta.env.DEV ? "development" : "production"} />
  </StrictMode>,
);
