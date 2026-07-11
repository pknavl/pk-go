interface ShortcutHelpProps {
  open: boolean;
  onClose: () => void;
}

const shortcuts = [
  { keys: "?", description: "Open this shortcuts panel" },
  { keys: "g then s", description: "Jump to sign-in card" },
  { keys: "g then p", description: "Jump to presenter self-service" },
  { keys: "g then u", description: "Jump to users and access" },
  { keys: "[ / ]", description: "Move focus to previous/next actionable control" },
  { keys: "Esc", description: "Close the shortcuts panel" }
];

export function ShortcutHelp({ open, onClose }: ShortcutHelpProps) {
  if (!open) {
    return null;
  }

  return (
    <div
      className="shortcut-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
    >
      <div className="shortcut-modal card stack">
        <div className="section-head">
          <div>
            <h2>Keyboard Shortcuts</h2>
            <p className="meta">Press the listed keys from anywhere in the app.</p>
          </div>
          <button className="secondary" onClick={onClose}>
            Close
          </button>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Keys</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {shortcuts.map((shortcut) => (
                <tr key={shortcut.keys}>
                  <td>
                    <code>{shortcut.keys}</code>
                  </td>
                  <td>{shortcut.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
