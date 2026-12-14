# Secret Santa Sleigh

One link runs a Secret Santa draw for the whole group. The organizer adds everyone, draws once and shares the link. Each person picks their name, enters their secret code and taps to unwrap a present that shows who they buy for, plus that person's wishlist if they wrote one. Nobody sees anyone else's match, and it all lives in the link: no backend, no account. Sound and music start muted.

**Live:** https://lab-santa.brettr7388.workers.dev/

## Screenshots

<img src="docs/01-organizer.png" alt="The organizer adds the group" width="260">
<img src="docs/02-present.png" alt="A wrapped present waiting to be opened" width="260">
<img src="docs/03-unwrapped.png" alt="The unwrapped present shows who you buy for" width="260">

## Run locally

```
python3 -m http.server 4311 --bind 127.0.0.1
```

Then open http://127.0.0.1:4311/. It needs to be served over http; opening `index.html` directly from disk won't load the JavaScript modules.

Unit tests for the draw: `npm test`.

## License

MIT. See [LICENSE](LICENSE).
