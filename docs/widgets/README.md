# Iris widgets, kept for the Iris app

Saved on this branch only. Not merged and not live. Tested in previews and with a stand-in Spotify, not on a real iPhone or real Spotify.

- `iphone-tile/`: the chosen iPhone widget. A record comes in over the top of a card, in a light and a dark theme, with Iris's icon as bare lines. `widget.js` holds every size, the colours (`THEMES`) and the icon's lines (`RAYS`). It is a Claude app widget, so a native iOS app needs it redrawn in SwiftUI from these measures. The song, time and cover are samples. `earlier-three-looks/` is an older dark version.
- The phone player, laptop mini player and lock screen controls are this branch's code: `frontend/widget.js`, `frontend/stage.css` and the other files its commits change. The laptop mini player was set aside in favour of the iPhone widget.
- `pictures/`: what each looks like.

The song's real cover needs the app's own Spotify data, or a now-playing address on Iris's server.
