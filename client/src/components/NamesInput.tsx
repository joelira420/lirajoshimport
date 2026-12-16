import { useState } from "react";

type Props = {
  names: string[];
  known: string[]; // names already seen on generated labels
  onChange: (names: string[]) => void;
};

const MAX_NAMES = 5;

// The list of assembler names linked to one account.
export default function NamesInput({ names, known, onChange }: Props) {
  const [text, setText] = useState("");

  function add() {
    const name = text.replace(/\s+/g, " ").trim();
    if (!name) return;
    setText("");
    if (names.some((n) => n.toLowerCase() === name.toLowerCase())) return;
    if (names.length >= MAX_NAMES) return;
    onChange([...names, name]);
  }

  return (
    <div className="field-block">
      <label className="field-label" htmlFor="names-input">
        Assembler names, as written in the TRAY WIP sheet
      </label>
      {names.length > 0 && (
        <div className="name-chips">
          {names.map((n) => (
            <span className="name-chip" key={n}>
              {n}
              <button type="button" className="name-chip-x" onClick={() => onChange(names.filter((x) => x !== n))}>
                Remove
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="names-add">
        <input
          id="names-input"
          className="input"
          list="known-assembler-names"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          placeholder="Pick from the list or type a name"
          autoComplete="off"
        />
        <datalist id="known-assembler-names">
          {known.map((k) => (
            <option key={k} value={k} />
          ))}
        </datalist>
        <button className="btn" type="button" onClick={add}>
          Add
        </button>
      </div>
      <p className="note">
        Add every spelling used for this person (up to {MAX_NAMES}). Capitals, extra spaces and
        titles like Mr. or Ms. are ignored when names are compared.
      </p>
    </div>
  );
}