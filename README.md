# Annotations

Draw on any screen of [Pi Roam](https://github.com/earendil-works/pi/tree/main/apps/roam), write on it by hand, and hand the marks to your agent. It reads your
words and what is inside each mark, so "make this shorter" needs no explaining.

[![Circling a paragraph, boxing a table, and referencing both marks in a message to the agent](docs/demo.gif)](docs/demo.mp4)

[Watch it in full quality](docs/demo.mp4). The demo runs on a throwaway Pi with made-up data and scripted answers.

## Install

You need [Pi Roam](https://github.com/earendil-works/pi/tree/main/apps/roam) 1.12 or later. On the Plugins page choose **Add plugin**, or run this while Pi Roam is running:

```sh
pi-roam plugin install git:github.com/isagi-y0ichi/pi-annotate
```

To update it later: `pi-roam plugin update git:github.com/isagi-y0ichi/pi-annotate`.

## Use

- **Draw:** the pen in the title bar, ⇧⌘A, or "Annotate the screen" in ⌘K. Lasso (L) or box (R) something, write, Enter.
  Draw the next one or press Esc to finish. The wheel still scrolls while you draw.
- **Reference:** type `@` and the mark's number, press its number on the screen and then the arrow, or "Add all to the
  message" in the panel. The agent reads your words, the text inside the mark, the screen and the element. With the arrow
  or "Add all" the marks leave the screen and wait under Done in the panel, where Reopen or ⌘Z brings one back.
- **Move:** drag the words to put them anywhere, or the number (or the line) to move the whole mark: it then sticks to
  what is under it. The panel moves by its head and the drawing bar by any empty part; double-click puts them back.
- **Undo and redo:** in the panel and the drawing bar, or ⌘Z and ⇧⌘Z after a press on a mark, the panel or while
  drawing. They cover drawing, writing, moving, finishing and deleting, until the page reloads.
- **Panel:** the button beside the pen, "All annotations" while drawing, or Annotations in a session's **+** menu, lists every mark on every screen. ↑ and ↓ step through them, opening the screen
  each is on. Lists over 20 have pages, and are added to a message a page at a time: an agent reads 20 mentions of one.
- **Colour:** a colour pressed while you write is that mark's; pressed with a mark's tools open, it paints that one.
- **Finish:** the tick puts a mark under Done and off the screen. The eye puts all of them away:
  nothing shows and nothing is stepped to until it is pressed again.

![Two marks on an answer, each with its number and a handwritten note](docs/marks.png)

A mark's number sits on its line, at the point nearest to its words, with an arrow from them to it. Both follow when
you drag the words; close together there is no arrow.

## Where a mark shows

A mark sticks to the element it was drawn on, not to a spot in the window.

| Drawn on | Shows |
| --- | --- |
| A page | on that page, whenever that element is there and not covered |
| Settings and other screens with an address of their own | whenever that section is open, over any page |
| The sidebar or the title bar | on every page |

Close the screen and the mark goes with it; open it again and it is back. It stays until you delete it. A deleted
session takes its marks along.

## Good to know

- Marks are yours alone, at most 300. The agent sees only those you reference, as they were then.
- A new mark gets the number after the highest there is; with none left, it starts at 1 again.
- Two tabs or panes of one page count as the same page: the element decides whether a mark shows.
- A mark in a menu or popup without an address can't open it: "go to" says so.
- What is inside a widget, a web page or another frame, a terminal or a board can't be read: the agent gets the frame,
  the size and your words.
- If a screen changes so much that the element is gone, the mark stays in the panel but no longer shows.
- No pictures and no recordings are taken: only text and facts of the page are read, when a mark is let go.

## Develop

```sh
npm install --ignore-scripts
npm run check
npm test        # needs Node 26.15 and Chrome or Chromium
```

`anchor.ts` names an element and finds it again, `places.ts` tells screens apart, `capture.ts` reads what is under a
mark, `overlay.ts` draws and follows. They read Pi Roam's own markup (`role="dialog"`, `data-coding-rail…`,
`data-scroll-anchor`, `data-composer`), which is not part of its plugin API: look there first if an update breaks it.
Tested with Pi Roam 1.12.0.

## License

[MIT](LICENSE). The handwriting is [Shantell Sans](https://github.com/arrowtype/shantell-sans), under the
[SIL Open Font License](fonts/LICENSE). This is a community plugin, not made or endorsed by Earendil.
