import pathlib,re
app=pathlib.Path('workspace/we-are-creators-hub/rebuild/app.js').read_text()
css=pathlib.Path('workspace/we-are-creators-hub/rebuild/style.css').read_text()
checks=[
 ("no prompt in enquiry/chat flow", "prompt('Reply')" not in app and 'prompt("Reply")' not in app and "prompt('Quotation" not in app),
 ("conversation list+pane", 'chat-layout' in app and 'data-conv' in app and 'chat-pane' in app),
 ("left/right bubbles", '.bubble.mine{align-self:flex-end' in css and 'align-self:flex-start' in css),
 ("composer+send+attach", 'chat-composer' in app and 'id="tmSend"' in app and 'attach-btn' in app),
 ("attachment cards", 'attach-card' in app and 'attach-dl' in app),
 ("timestamps+receipts", 'bubble-meta' in app and 'Read' in app),
 ("refresh preserves draft", 'tmRefresh' in app and 'saveThreadDraft(ctx,e); // unsent' in app),
 ("draft autosave/restore/clear-on-send", 'wach_thread_draft:' in app and 'clearThreadDraft(sendCtx,e)' in app),
 ("enter to send", "ev.key==='Enter'" in app),
 ("inline quotation panel", 'tmQuoteSave' in app and 'tm-quotation' in app),
 ("scroll to bottom", 'scrollThreadBottom' in app),
 ("mobile layout", '@media(max-width:900px){.chat-layout' in css),
 ("lime/charcoal branding", '#C8F539' in css and '#242424' in css),
 ("setup retry", 'tmSetupRetry' in app),
]
for n,ok in checks: print(('PASS' if ok else 'FAIL'),n)
print(f"{sum(o for _,o in checks)}/{len(checks)} PASS")
