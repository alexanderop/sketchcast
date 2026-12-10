- **`pnpm check` failed once and passed on the second run** (Checks). A flaky test, not this change:

     × follows a drag, and remembers the size once it ends 15060ms
 FAIL   browser (chromium)  src/Resizer.browser.test.ts > Resizer > follows a drag, and remembers the size once it ends

The end of the output:
The component holds "/v/vapor" but the Router is at "/". Initialize the root with Router.props or Router.currentRoute.
stderr | src/Shortcuts.browser.test.ts > Shortcuts in Chromium > opens from the ? button, and Escape closes it and puts the focus back on the button
[Error: ResizeObserver loop completed with undelivered notifications.]
10:52:04 PM [vite] http proxy error: /media/showcase/file/shots/release.png
Error: connect ECONNREFUSED 127.0.0.1:4184
    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:2083:16)
stderr | src/Shortcuts.browser.test.ts > Shortcuts in Chromium > sits in the top layer below the button, inside the window
[Error: ResizeObserver loop completed with undelivered notifications.]
stderr | src/Shortcuts.browser.test.ts > Shortcuts in Chromium > opens at its top with the focus in the filter, which narrows the list
[Error: ResizeObserver loop completed with undelivered notifications.]
stderr | src/Shortcuts.browser.test.ts > Shortcuts in Chromium > closes, then asks for the tour
[Error: ResizeObserver loop completed with undelivered notifications.]
stderr | src/VideoSettings.browser.test.ts > VideoSettings in Chromium > asks to open from the gear, asks to close on Escape, and puts the focus back on the gear
[Error: ResizeObserver loop completed with undelivered notifications.]

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL   browser (chromium)  src/Resizer.browser.test.ts > Resizer > follows a drag, and remembers the size once it ends
Error: expect(element).toHaveAttribute("aria-valuenow", "441") // element.getAttribute("aria-valuenow") === "441"

Expected the element to have attribute:
  aria-valuenow="441"
Received:
  aria-valuenow="300"
 ❯ src/Resizer.browser.test.ts:147:32
    145|     // The press lands 4px into the edge, which starts 5px before the …
    146|     const size = SCENE_LIST.initial + 101;
    147|     await expect.element(list).toHaveAttribute("aria-valuenow", String…
       |                                ^
    148|     expect(widthOf("Scene list")).toBe(size);
    149|     await expect.element(list).not.toHaveClass("dragging");

Caused by: Error: Matcher did not succeed in time.

Trace:
  step             locator                                                     start  duration  location
  dragAndDrop      getByRole('separator', { name: 'Resize the scene list' })   +10ms     213ms  src/Resizer.browser.test.ts:141:21
  toHaveAttribute  getByRole('separator', { name: 'Resize the scene list' })  +223ms   14679ms  src/Resizer.browser.test.ts:147:18

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/1]⎯
