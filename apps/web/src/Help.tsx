import { Modal } from "./Modal";
import { SHORTCUTS } from "./shortcuts";
import { useUi } from "./ui";

/** The keyboard-shortcut dialog. Opened from the toolbar or by pressing ?. */
export function HelpModal() {
  const open = useUi((s) => s.helpOpen);
  const setHelpOpen = useUi((s) => s.setHelpOpen);
  if (!open) return null;
  return (
    <Modal kicker="Help" title="Keyboard shortcuts and tips" onClose={() => setHelpOpen(false)} width={620}>
      <table className="keys">
        <tbody>
          {SHORTCUTS.map((s) => (
            <tr key={s.keys}>
              <td>
                <kbd>{s.keys}</kbd>
              </td>
              <td>{s.action}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="modal-note">
        Wire parts by dragging from an output dot to an input dot. Each input accepts one wire. On a Mac, use Cmd in
        place of Ctrl.
      </p>
    </Modal>
  );
}
