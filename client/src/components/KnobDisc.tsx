import type { Lit } from "../useSignalLights";

type Props = {
  outer?: Lit; // the outer ring turning left or right
  inner?: Lit; // the inner knob turning left or right (dual knobs only)
  push?: Lit; // the push button
  dual: boolean; // true: outer ring and inner knob; false: a single knob
  small?: boolean;
};

// A round knob for the side columns. Whatever is turned or pushed lights up.
export default function KnobDisc({ outer, inner, push, dual, small = false }: Props) {
  return (
    <svg className={`av-disc${small ? " small" : ""}`} viewBox="0 0 140 140" aria-hidden="true">
      <circle className={`enc-outer${outer ? " lit" : ""}`} cx="70" cy="70" r="60" />
      {dual && <circle className={`enc-inner${inner ? " lit" : ""}`} cx="70" cy="70" r="40" />}
      <circle className={`enc-push${push ? " lit" : ""}`} cx="70" cy="70" r={dual ? 16 : 24} />
    </svg>
  );
}