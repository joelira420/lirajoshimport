import type { ReactNode } from "react";

type ScreenProps = {
  title: string;
  description?: string;
  children?: ReactNode;
};

export default function Screen({ title, description, children }: ScreenProps) {
  return (
    <>
      <div className="screen-head">
        <div>
          <h2 style={{ margin: "0 0 6px" }}>{title}</h2>
          {description && (
            <p className="note" style={{ margin: 0 }}>
              {description}
            </p>
          )}
        </div>
        {children}
      </div>
    </>
  );
}