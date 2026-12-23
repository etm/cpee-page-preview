# cpee-page-preview

Edit the pages that processes show to people, and see them the way they are
shown:

* **frames** ([cpee-frames](https://github.com/etm/cpee-frames)): a full html
  document in an iframe, that includes `frames.js`.
* **worklist forms** ([cpee-worklist](https://github.com/etm/cpee-worklist)):
  an html fragment that the worklist puts into its container, with
  `<worklist-form-load>`, `<worklist-include>` and
  `<worklist-relative-include>`.

Left: the html, and below it the data the page gets as `cpee.data` (name/value
pairs, the values are strings). Right: the preview. Nothing is sent anywhere:
`cpee_callback(cpee.callback, json)` and submitting a worklist form only log
what would be sent to the browser console.

Every file that a worklist form includes (`<worklist-include>`,
`<worklist-relative-include>`, also inside included files) gets a tab of its
own next to the tab of the page. It is edited and saved like the page, and the
preview uses the edited version. Relative includes are resolved against the
directory of the page, as in cpee-worklist. A tab disappears when its file is
no longer included, unless it was changed.

If the location of a file sends change notifications as server-sent events
(an `EventSource` on its url, as
[cpee-dstore](https://github.com/etm/cpee-dstore) offers), changes made
elsewhere are loaded: without local changes the editor gets the new version
at once, with unsaved local changes a bubble at the tab asks whether to load
it. If the page is deleted, the preview is blanked and the browser tab closes
(browsers only allow that for tabs opened by a script, otherwise a bubble says
that it was deleted). Locations without server-sent events are only loaded at
the start.

Served at `https://localhost/page-preview/`, for example:

```
https://localhost/page-preview/?page=examples/form.html&data={"schadenssumme":"1200","text":"kaputt"}
https://localhost/page-preview/?page=examples/frame.html&data={"schadenssumme":"1200","text":"kaputt"}
https://localhost/page-preview/?page=examples/form-include.html&data={"schadenssumme":"1200"}
```

Parameters:

* `page`: url of the html. Saving sends a PUT to it; if the location does not
  support that, Save is replaced by Download. Relative links of a frame and
  `<worklist-relative-include>` are resolved against it. Without it the page
  starts empty, with Download instead of Save.
* `data`: a json object, the initial `cpee.data`.
* `kind`: `auto` (default), `frames` or `worklist`.
* `user`: the user a worklist form is sent as (default `preview`).

## Which kind a page is

With `auto`, a page with worklist tags (`<worklist-form-load>`,
`<worklist-include>`, `<worklist-relative-include>`, or
`form="worklist-form"`) is a worklist form; otherwise a full document
(`<!DOCTYPE`, `<html>`) or one that includes `frames.js` is a frame; anything
else is a worklist form. The parameter `kind` overrides it.

## The api of a page

The same in both:

| | |
|-|-|
| `cpee.data` | the data (an object) |
| `cpee.callback` | the url to send the result to |
| `cpee_callback(cpee.callback, json)` | send the result (a frame sends `json`, a worklist form `{user, raw: [], data: json}`) |
| `cpee:message` | event on `document` when the data is there |

Read the data in a `cpee:message` listener, that works in both: in a frame the
data arrives after the page has loaded, in a worklist form it is there before
the `<worklist-form-load>` code runs.

The preview replaces the `frames.js` of a frame with its own version, as the
real one only accepts messages from `cpee.org` and `tum.de`.

## Setup

```
npm install
node bin/cpee-page-preview cpui DIR
```

copies the ui and its libs (`js_libs/`) to DIR, which has to be served as
document root. The worklist container also loads `/js_libs/strftime.min.js`
and `/js_libs/marked.min.js` (as in cpee-worklist), which are not part of
these libs.

## Dependencies

* [jQuery](https://jquery.com)
* [uidashjs](https://www.npmjs.com/package/uidashjs)
* [relaxnguijs](https://www.npmjs.com/package/relaxnguijs)
