# Papers & Pixels roadmap

Plans for new games and new tools. Each item lists what it is, why it fits, and a rough size (S = a day, M = a few days, L = a week or more). Everything runs in the browser, saves only to the player's device, and follows the shared puzzle page, theme tokens, HowToUse, and UsefulDetails conventions in `AGENTS.md`.

## Games

The homepage already groups games by kind. These add three new groups: Arcade, Board, and Cards. When a group goes live, add its filter chip in `src/pages/index.astro`, a drawing in `src/scripts/game-art.js`, and recheck the featured cards so every row of the games grid stays full.

### 1. Snake (Arcade, M)
- Steer a growing snake to food without hitting walls or itself.
- Speeds: Relaxed, Normal, Quick. Optional wrap-around walls.
- Arrow keys or swipes; pause when the tab is hidden.
- Daily game: food appears in the same places for everyone that day.
- Best score per speed, kept on the device.
- Why: the most recognised arcade game, quick to play, good for all ages.

### 2. Four in a Row (Board, M)
- Drop discs into a 7 × 6 grid; first to line up four wins.
- Play the computer (Easy, Medium, Hard, using a minimax search that looks further ahead on harder levels) or a friend on the same device.
- Undo, a highlight of the winning line, and a hint for the next move.
- Name: use "Four in a Row", not the trademarked "Connect Four".

### 3. Checkers (Board, L)
- 8 × 8 board, standard rules: diagonal moves, captures, kings.
- Setting: captures required or optional (players disagree on this).
- Play the computer at three levels, or a friend.
- Highlight legal moves and multi-jump paths; undo.

### 4. Solitaire (Cards, L)
- The classic game where you build four suit piles from ace to king (often called Klondike).
- Draw 1 or Draw 3; unlimited undo; tap a card to send it where it fits; finish automatically once every card is face up.
- Daily deal that everyone gets; option to deal only games that can be won.
- Card faces drawn in our own style, readable on phones.

### 5. Word Ladder (Words, M)
- Turn one word into another by changing one letter at a time, each step a real word (a puzzle Lewis Carroll called Doublets).
- Daily ladder plus three lengths (4, 5, and 6 letters).
- Needs a word list that may be redistributed, such as the public domain ENABLE list. Check the licence before adding it.

### 6. Anagram (Words, S to M)
- Find as many words as you can from seven letters; one word uses them all.
- Daily letters, a progress bar, and a list of found words.
- Shares the word list with Word Ladder.

**Suggested order:** Snake, Four in a Row, Word Ladder, Solitaire, Checkers, Anagram. Each one fills a new group early, and Solitaire and Checkers can wait because they take the most work.

## Tools

Small, focused pages that people search for. Each gets a card in the homepage Tools strip and a link on the About page.

### 1. Split PDF (S)
- Pick pages or ranges from a PDF and save them as a new file, or split every page into its own file.
- Why: the natural partner to Merge PDF; reuses `pdf-lib` and the PDF page previews we already have.

### 2. QR Code Maker (S)
- Text, link, Wi-Fi, or contact details into a QR code; choose size, colours, and margin; download PNG or SVG.
- Needs a small, MIT-licensed QR library, bundled and served by the site.

### 3. Colour Palette from Image (S)
- Drop in a photo to get its main colours as swatches with hex and RGB values; tap a point to pick its exact colour.
- Why: fits Image Tools and Coloring Studio, which already read images in the browser.

### 4. CSV, JSON, and Excel Converter (M)
- Convert between CSV, JSON, Excel, and Parquet, with a preview of the first rows.
- Why: builds on the Data Viewer's file reading, which already handles large files.

### 5. Unit Converter (S)
- Length, weight, temperature, volume, area, speed, and cooking measures, converting as you type.
- Why: steady everyday searches; no files involved.

### 6. Word and Character Counter (S)
- Words, characters, sentences, reading time, and the most used words for pasted text.

**Suggested order:** Split PDF, QR Code Maker, Colour Palette from Image, then the rest.

## Making the site feel made by a person

Things that currently read as generated, and what to do instead. None of these needs a redesign.

### Every page follows the same template
Small uppercase label, big centred title, one centred sentence, the tool, "How to use" with steps numbered 01, 02, 03, then "Common questions". Repeated across 27 pages, the sameness is the giveaway.
- Drop the 01 / 02 / 03 numbering; plain numbers or short headings read more naturally.
- Let pages differ where the subject differs: a short history note on the classic puzzles, a worked example for Kakuro or Zebra, a size table for Image Tools. Skip "How to use" where the tool is obvious.
- Use the small uppercase labels ("PUZZLES", "DATA FILES") less, or replace them with something specific, such as "Logic puzzle · about 10 minutes".

### Copy that sounds like marketing
- Words like "calm", "quiet", "gentle", "everyday", and "simple" appear on many pages. Say specific things instead, such as "Opens CSV files several gigabytes in size" or "Every grid has one answer".
- Browser tab titles all follow "Name — Long Description With Ampersands". Shorter, plainer titles read better (for example "Kakuro: number crossword puzzles").
- The same three FAQs (today's puzzle, timer, saved progress) appear on all 12 puzzle pages. Keep one shared help page and leave game-specific questions on each page.

### No sign of the person behind it
- The About page states aims rather than saying who made the site and why. A few honest sentences in your own voice would change the feel of the whole site.
- Add a short "What's new" list with real dates, which shows the site is looked after.
- Number the daily puzzles ("Sudoku #128") and credit where the puzzles come from (Nonogram's Japanese origins, the 15 Puzzle of the 1880s).
- A custom 404 page with some personality.

### Everything is too uniform
- Every card, panel, and button has the same radius, border, and shadow. Vary them by role: the game board can be bold, side panels can be plain with no border.
- Give each game page one detail of its own, such as Kakuro's clue triangles echoed in its header or a short note about the puzzle's inventor.

**Done on 26 November 2026:** About page rewritten in plain language, step numbers removed, shared puzzle questions moved to Puzzle help, shorter tab titles, specific labels and a history note on every puzzle page, numbered daily puzzles, a What's new page, a custom 404 page, plainer copy, and no frame around the puzzle area.

**Still open:**
- A short "Who made this" note on the About page, written by the site's owner.
- Worked examples for the trickier puzzles (Kakuro, Zebra) and a size table for Image Tools.
- Varying the card styles on the tool pages and the homepage.
