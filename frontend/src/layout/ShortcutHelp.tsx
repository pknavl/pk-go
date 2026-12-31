import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "../components/catalyst/table";
import type { NavItem } from "./nav";
import { InfoDialog } from "../components/ui";

export function ShortcutHelp({
  open,
  onClose,
  items
}: {
  open: boolean;
  onClose: () => void;
  items: NavItem[];
}) {
  const shortcuts = [
    { keys: "?", description: "Open this panel" },
    ...items.flatMap((item) =>
      item.href === "/events"
        ? [
            { keys: "g then e, then e or Enter", description: "All events" },
            { keys: "g then e, then 1 to 9", description: "An upcoming event, soonest first" },
            { keys: "g then e, then 0", description: "The most recent event" }
          ]
        : [{ keys: `g then ${item.shortcut}`, description: item.name }]
    ),
    { keys: "Esc", description: "Close this panel" }
  ];

  return (
    <InfoDialog open={open} onClose={onClose} title="Keyboard shortcuts">
      <Table dense>
        <TableHead>
          <TableRow>
            <TableHeader>Keys</TableHeader>
            <TableHeader>Action</TableHeader>
          </TableRow>
        </TableHead>
        <TableBody>
          {shortcuts.map((shortcut) => (
            <TableRow key={shortcut.keys}>
              <TableCell>
                <kbd className="font-mono">{shortcut.keys}</kbd>
              </TableCell>
              <TableCell>{shortcut.description}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </InfoDialog>
  );
}
