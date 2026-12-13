// the about page's contact buttons: React Bits GlassIcons. email (purple) and phone (green) show their value under the
// buttons (the page's script does that, on the "contact-reveal" event), linkedin is the "in" on linkedin blue, and
// the cv is a sheet of paper, on grey
import { useEffect, useRef, useState } from "react";
import GlassIcons from "./react-bits/GlassIcons.jsx";
import { useSiteTheme } from "./feed/hooks.js";

const reveal = (value) => () => window.dispatchEvent(new CustomEvent("contact-reveal", { detail: value }));

const MailIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round">
    <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
    <path d="M3.5 6.5 12 13l8.5-6.5" />
  </svg>
);

const PhoneIcon = (
  <svg viewBox="0 0 24 24" fill="currentColor">
    <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2Z" />
  </svg>
);

// the "in" of the linkedin logo, on its own
const InIcon = (
  <svg viewBox="0 0 24 24" fill="currentColor">
    <rect x="3" y="9" width="4.4" height="12" rx="0.6" />
    <circle cx="5.2" cy="4.8" r="2.5" />
    <path d="M10 9.6c0-.3.3-.6.6-.6h3.3c.3 0 .6.3.6.6v1.2c.8-1.3 2.2-2.1 4-2.1 3 0 4.5 1.9 4.5 5.4v6.3c0 .3-.3.6-.6.6h-3.2c-.3 0-.6-.3-.6-.6v-5.8c0-1.6-.6-2.4-1.9-2.4-1.4 0-2.1.9-2.1 2.6v5.6c0 .3-.3.6-.6.6h-3.4c-.3 0-.6-.3-.6-.6V9.6Z" />
  </svg>
);

// the cv: a sheet of paper with a folded corner and a few lines of text
const CvIcon = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8Z" />
    <path d="M14 2.5V8h5.5" />
    <path d="M8.5 12.5h7M8.5 16.5h7" />
  </svg>
);

export default function ContactIcons({ cv }) {
  const theme = useSiteTheme();
  // the icons' own intro plays once their row has dropped in (script.js, afterDropIn), not underneath it
  const holder = useRef(null);
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (window.afterDropIn) window.afterDropIn(holder.current, () => setLanded(true));
    else setLanded(true);
  }, []);
  const items = [
    { id: "email", label: "email", color: "purple", icon: MailIcon, onClick: reveal("antonioplr@pm.me") },
    { id: "phone", label: "phone", color: "green", icon: PhoneIcon, onClick: reveal("+351 925 307 378") },
    {
      id: "linkedin",
      label: "linkedin",
      color: "linear-gradient(135deg, #2b86e0, #0a66c2)",
      icon: InIcon,
      href: "https://www.linkedin.com/in/antonio-palmeirim-912200265/",
      target: "_blank",
    },
    { id: "cv", label: "cv", color: "graphite", icon: CvIcon, href: cv, download: true },
  ];
  return (
    <div ref={holder} className="contact-glass-holder">
      {landed && (
        <GlassIcons items={items} size={60} gap={24} columns={4} plate="circle" roundness={1} spread={0.12} theme={theme} className="contact-glass" />
      )}
    </div>
  );
}
