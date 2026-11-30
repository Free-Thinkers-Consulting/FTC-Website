/* Meta Pixel for the main site. One pixel for the whole company: CLARITY Method Pixel.
   Loaded on every page. Runs only on the live site, so previews never send events,
   and not for visitors whose browser sends a Global Privacy Control signal. */
(function () {
  var host = location.hostname;
  if (host !== "freethinkersconsulting.com" && host !== "www.freethinkersconsulting.com") return;
  if (navigator.globalPrivacyControl) return;

  !function(f,b,e,v,n,t,s)
  {if(f.fbq)return;n=f.fbq=function(){n.callMethod?
  n.callMethod.apply(n,arguments):n.queue.push(arguments)};
  if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';
  n.queue=[];t=b.createElement(e);t.async=!0;
  t.src=v;s=b.getElementsByTagName(e)[0];
  s.parentNode.insertBefore(t,s)}(window, document,'script',
  'https://connect.facebook.net/en_US/fbevents.js');

  fbq("init", "1034179925665305");
  fbq("track", "PageView");

  /* Membership thank-you page: report the sale once per Stripe checkout, with the
     amount Stripe says was paid. Free test orders report nothing. */
  if (location.pathname === "/membership/welcome/") {
    var id = new URLSearchParams(location.search).get("session_id") || "";
    var key = "meta_purchase_" + id;
    var seen = false;
    try { seen = !!localStorage.getItem(key); } catch (err) {}
    if (/^cs_live_[A-Za-z0-9]{20,}$/.test(id) && !seen) {
      fetch("https://start.freethinkersconsulting.com/.netlify/functions/membership-sale?session_id=" + encodeURIComponent(id))
        .then(function (r) { return r.ok ? r.json() : { value: 0 }; })
        .then(function (sale) {
          if (!(sale.value > 0)) return;
          fbq("track", "Purchase", { value: sale.value, currency: sale.currency, content_name: "CLARITY Membership" }, { eventID: id });
          try { localStorage.setItem(key, "1"); } catch (err) {}
        })
        .catch(function () {});
    }
  }
})();
