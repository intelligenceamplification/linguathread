import { redirect } from "next/navigation";
import PreviewClient from "./preview-client";

export const metadata = { robots: { index: false, follow: false }, alternates: { canonical: null } };

export default function MultilingualPreviewPage() {
 // Keep the tentative courses in the repo, but don't expose them in the released app.
 if (process.env.NODE_ENV !== "development" && process.env.NUEVO_FLOW_ENABLE_LAB_PREVIEW !== "1") redirect("/");
 return <PreviewClient />;
}
