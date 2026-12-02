import { useEffect, useState } from "react";

type FailureItem = {
  group?: string | null;
  text: string;
};

type Props = {
  station: string;
  username?: string | null;
  at: string;
  items: FailureItem[];
  comment?: string | null;
};

function formatFailureMeta(username: string | null | undefined, at: string): string {
  const parts: string[] = [];
  if (username) parts.push(username);

  const d = new Date(at);
  if (Number.isNaN(d.getTime())) {
    if (at) parts.push(at);
  } else {
    const datePart = d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
    });
    const timePart = d.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
    });
    parts.push(datePart, timePart);
  }

  return parts.join(" | ");
}

export default function LastFailureBanner({
  station,
  username,
  at,
  items,
  comment,
}: Props) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const title = `Failed at ${station}`;
  const meta = formatFailureMeta(username, at);

  return (
    <>
      <button
        type="button"
        className="lf-banner"
        onClick={() => setOpen(true)}
      >
        <span className="lf-banner-title">{title}</span>
        {meta && <span className="lf-banner-meta">{meta}</span>}
      </button>

      {open && (
        <div
          className="overlay lf-modal-overlay"
          onClick={() => setOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-labelledby="lf-modal-heading"
        >
          <div className="lf-modal" onClick={(e) => e.stopPropagation()}>
            <h3 id="lf-modal-heading" className="lf-modal-title">
              {title}
            </h3>

            {meta && <div className="lf-modal-meta">{meta}</div>}

            {items.length > 0 && (
              <ul className="lf-modal-list">
                {items.map((item, idx) => (
                  <li key={idx} className="lf-modal-item">
                    {item.group && (
                      <span className="lf-modal-group">{item.group}</span>
                    )}
                    <span className="lf-modal-text">{item.text}</span>
                  </li>
                ))}
              </ul>
            )}

            {comment && (
              <div className="lf-modal-comment">
                <strong>Comment:</strong> {comment}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}