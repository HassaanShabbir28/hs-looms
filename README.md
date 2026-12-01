# HS Looms free website

A copy of the Shopify storefront that runs without a Shopify plan. Orders and forms go to WhatsApp.

## See it on your computer
Double-click **`preview.bat`**. It opens http://localhost:8080. Close the black window to stop.
(Opening the HTML files directly will not work.)

## Publish after you approve (Cloudflare Pages, free)
1. Create an account at dash.cloudflare.com.
2. Workers & Pages > Create > Pages > **Upload assets**.
3. Choose a project name (this becomes `name.pages.dev`).
4. Upload the **`dist`** folder and deploy.
5. If your address is not `hs-looms.pages.dev`, put the real one in `config.json` as `siteUrl`, rebuild, and upload again.
6. Optional: add the site in Google Search Console and submit `/sitemap.xml`.

## Change products, prices or text
Edit them in your Shopify admin or Theme Editor as usual, then rebuild from the project folder:

    node static-site/build.mjs

and upload `dist` again. The build only reads from Shopify. Anything edited by hand inside `dist` is replaced.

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
Put a Google Apps Script web app URL in `config.json` as `formEndpoint` and rebuild. Use this script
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
