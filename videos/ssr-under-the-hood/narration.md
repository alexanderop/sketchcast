# How SSR works in Nuxt: narration

The question: what happens between a request and a Nuxt page you can click?

Parts, joined with "but" and "therefore":

1. A Nuxt page shows up with JavaScript off, **but** its button is dead.
2. **Therefore** look at a plain Vue app first: it sends an empty div, **so** nothing shows until the JavaScript ran.
3. **But** what if the server ran the components first? **Therefore** finished HTML arrives.
4. **But** HTML is just text, **therefore** the app runs a second time in the browser and attaches to it.
5. **But** if it runs twice, does it fetch twice? No, **because** the server ships the data inside the HTML.
6. **But** code now runs in two places, **therefore** a rule for when SSR is worth it.

## What happens before the page shows?

Let's say we open a Nuxt page with JavaScript turned off. The page is there, but the button is dead. So the HTML came from somewhere, without any JavaScript in the browser. And what has to happen before that button works? That's SSR in Nuxt, so let's look at what the server really sends, how the page wakes up in the browser, and where this breaks.

## A Vue app without SSR

To get there, let's first turn SSR off and see what a plain Vue app does. Now this is all the server sends: an empty div and a script tag. So the browser downloads the JavaScript and runs the app, then the app fetches its data, and only then do we see a page. And if we view the page source, there's nothing in it. So on a slow phone, that's a white screen until all of it is done. And anything that doesn't run JavaScript, like a link preview, gets nothing.

## Run the app on the server first

But what if the server ran our Vue components first? Then it could send finished HTML, and the browser shows it right away. And that's server-side rendering. The Nuxt docs call it universal rendering, and it's on by default. Under the hood, Vue has a function that turns the whole app into one string of HTML. So now when we view the source, our list is right there in the HTML.

## How the page wakes up

But HTML is just text. The click handler on our button didn't survive the trip. So the browser still downloads the same app, and runs it a second time. But this time Vue doesn't create the elements. It walks the ones already there and attaches the listeners. And that's hydration. The page looks done before it works. And if we slow the network down, we can see that gap: the button only works once hydration is done.

## Is the data fetched twice?

Now, if the app runs twice, does it fetch its data twice? Let's say we load products with useFetch. The server fetches them, and writes the result into the HTML, in a script tag. And when the app starts in the browser, useFetch reads that instead of calling the API. So if we filter the network tab, there's no request for products on the first load.

## Where it breaks, and my take

But here's the catch: our code now runs in two places, and the server has no window. So anything that needs the browser goes in onMounted, which only runs on the client. And if the two runs disagree, like on a timestamp, Vue can't match the HTML. Then we get a hydration mismatch warning in the console. So while SSR gets the page on screen sooner, our code runs twice, and both runs have to agree. My rule of thumb: if a page is public, keep SSR on. If it's a dashboard behind a login, turning it off is fine. Let me know where hydration has bitten you.
