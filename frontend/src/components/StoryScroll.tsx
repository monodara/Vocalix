import { useEffect, useRef, useState } from "react";
import Modal from "./Modal";
import { api, ApiError, englishMessage } from "../services/api";

type Props = {
  text: string;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onChange: (text: string) => void;
  softLimit: number;
  maxLimit: number;
  draggable: boolean;
  language: string;
  onLanguageChange: (language: string) => void;
};

const ACCEPT = ".txt,.md,.markdown,.docx,.pdf";

const LANGUAGES = [
  ["auto", "Auto-detect"],
  ["zh", "Chinese"],
  ["en", "English"],
  ["ja", "Japanese"],
  ["ko", "Korean"],
  ["fr", "French"],
  ["de", "German"],
  ["es", "Spanish"],
  ["pt", "Portuguese"],
  ["ru", "Russian"],
  ["th", "Thai"],
  ["id", "Indonesian"],
  ["vi", "Vietnamese"],
  ["it", "Italian"],
  ["ms", "Malay"],
  ["fil", "Filipino"],
  ["ar", "Arabic"],
] as const;

function ScrollIcon() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className="icon icon--scroll">
      <rect x="9" y="7" width="22" height="26" rx="3" fill="currentColor" />
      <path d="M9 7h22v5H9z" fill="#E2D2AC" />
      <g stroke="#2A2436" strokeWidth="1.5" strokeLinecap="round">
        <path d="M14 16h12M14 21h12M14 26h7" />
      </g>
    </svg>
  );
}

export default function StoryScroll({
  text,
  open,
  onOpen,
  onClose,
  onChange,
  softLimit,
  maxLimit,
  draggable,
  language,
  onLanguageChange,
}: Props) {
  const [draft, setDraft] = useState(text);
  const [importing, setImporting] = useState(false);
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setDraft(text);
      setNote("");
      setNoteError(false);
    }
  }, [open, text]);

  const chars = draft.length;
  const overSoft = chars > softLimit;
  const overHard = chars > maxLimit;

  const save = () => {
    onChange(draft.trim());
    onClose();
  };

  const importFile = async (file: File) => {
    setImporting(true);
    setNoteError(false);
    setNote("Reading file…");
    try {
      const result = await api.extractStory(file);
      setDraft(result.text);
      setNote(
        `${result.format} · ${result.chars} chars${result.truncated ? ` · truncated to ${maxLimit} chars` : ""}`,
      );
    } catch (err) {
      setNoteError(true);
      setNote(englishMessage(err instanceof ApiError ? err.message : "Could not read this file."));
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      <div
        className={`material ${text ? "material--ready" : "material--empty"}`}
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen();
          }
        }}
        draggable={draggable}
        onDragStart={(event) => {
          event.dataTransfer.setData("application/x-vocalix", "story");
          event.dataTransfer.effectAllowed = "copy";
        }}
      >
        <span className="material__icon material__icon--gold">
          <ScrollIcon />
        </span>
        <span className="material__body">
          <span className="material__title">Story Scroll</span>
          <span className="material__sub">
            {text ? `${text.length} chars · Ready` : "Story text · click to add or import a file"}
          </span>
        </span>
        <span className={`material__state ${text ? "is-ready" : ""}`} aria-hidden="true" />
      </div>

      <Modal
        title="Story Scroll"
        subtitle="The original story is preserved exactly as written."
        open={open}
        onClose={onClose}
        footer={
          <>
            {text ? (
              <button
                type="button"
                className="btn btn--ghost btn--danger"
                onClick={() => {
                  onChange("");
                  onClose();
                }}
              >
                Remove
              </button>
            ) : null}
            <span className="modal__spacer" />
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={save}
              disabled={!draft.trim() || overHard}
            >
              Save
            </button>
          </>
        }
      >
        <div className="modal__row">
          <button
            type="button"
            className="btn btn--ghost btn--small"
            onClick={() => fileRef.current?.click()}
            disabled={importing}
          >
            {importing ? "Reading…" : "Import file"}
          </button>
          <span className="modal__hint">TXT · Markdown · Word · PDF</span>
          <label className="modal__lang">
            Reading language
            <select value={language} onChange={(event) => onLanguageChange(event.target.value)}>
              {LANGUAGES.map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <input
            ref={fileRef}
            type="file"
            accept={ACCEPT}
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void importFile(file);
            }}
          />
        </div>

        <textarea
          className="story-input"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            const file = event.dataTransfer.files?.[0];
            if (file) void importFile(file);
          }}
          placeholder="Once upon a time, in a quiet forest... (you can also drop a TXT / Markdown / Word / PDF file here)"
          autoFocus
          spellCheck={false}
        />

        {note ? <p className={`modal__note ${noteError ? "is-error" : ""}`}>{note}</p> : null}

        <div className={`counter ${overHard ? "counter--error" : overSoft ? "counter--warn" : ""}`}>
          <span>
            {chars} / {maxLimit} chars
          </span>
          <span>
            {overHard
              ? `Over the ${maxLimit}-char limit. Shorten the story before saving.`
              : overSoft
                ? `Above ${softLimit} chars — generation will be noticeably slower`
                : `Recommended: under ${softLimit} chars`}
          </span>
        </div>
      </Modal>
    </>
  );
}
