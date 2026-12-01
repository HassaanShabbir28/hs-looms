# HS Looms free website

A copy of the Shopify storefront that runs without a Shopify plan. Orders and forms go to WhatsApp.

## See it on your computer
Double-click **`preview.bat`**. It opens http://localhost:8080. Close the black window to stop.
(Opening the HTML files directly will not work.)

## Hosting (Cloudflare, connected to this repository)
`wrangler.jsonc` publishes the `dist` folder. In the Cloudflare project keep:

| Setting | Value |
|---|---|
| Build command | empty |
| Deploy command | `npx wrangler deploy` |
| Root directory | `/` |

Every push to `main` redeploys. After you know the live address, put it in `site-settings.json` as
`siteUrl`, rebuild and push. Optional: add the site in Google Search Console and submit `/sitemap.xml`.

## Change products, prices or text
Edit them in your Shopify admin or Theme Editor as usual, then rebuild from the project folder:

    node static-site/build.mjs

and commit and push. The build only reads from Shopify. Anything edited by hand inside `dist` is replaced.

## Differences from the Shopify version
| Feature | Here |
|---|---|
| Checkout | A delivery details page that sends the order on WhatsApp. No online payment |
| Cart | Saved in the visitor's browser |
| Forms and newsletter | Open WhatsApp with the details; the visitor presses send |
| Account sign-in | Not available |
| Search and filters | Run in the browser |
| Privacy policy | Rewritten for this site: please review it |

## Optional: also receive forms by email
Put a Google Apps Script web app URL in `site-settings.json` as `formEndpoint` and rebuild. Use this script
(script.google.com > New project > Deploy > Web app, execute as you, access anyone):

    function doPost(e) {
      var d = JSON.parse(e.postData.contents);
      var text = Object.keys(d.fields).map(function (k) { return k + ': ' + String(d.fields[k]).slice(0, 2000); }).join('\n');
      MailApp.sendEmail('YOUR-EMAIL', 'Website ' + String(d.form).slice(0, 30), text);
      return ContentService.createTextOutput('ok');
    }

Anyone who finds the URL can post to it, so remove the deployment if you receive spam.

## Moving back to Shopify
When you take a plan, the Shopify store is ready. Page addresses are the same on both.
