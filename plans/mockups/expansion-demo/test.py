from playwright.sync_api import sync_playwright
import sys
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/chromium')
    for w,url in [(390,'http://127.0.0.1:3000/'),(1340,'http://127.0.0.1:3000/')]:
        page=b.new_page(viewport={'width':w,'height':850})
        errors=[]
        page.on('pageerror',lambda err: errors.append(str(err)))
        page.set_default_timeout(2500)
        page.goto(url)
        page.evaluate('document.fonts.ready')
        if len(sys.argv)>1:
            page.screenshot(path=f'{sys.argv[1]}/{w}.png',full_page=True)
        def click(op):
            sel='dialog ' if page.locator('dialog').is_visible() else ''
            page.locator(sel+'[data-do="'+op+'"]').first.click()
        def submit():
            page.locator('form [type=submit]').click()
        def amount(n):
            page.locator('input[name=amount]').fill(str(n))
            submit()
        def stats(net,dep,exp,due):
            assert page.evaluate('stats()')==dict(net=net,dep=dep,exp=exp,due=due,cap=net-dep-exp)
            assert page.locator('.money bdi').inner_text()==f'{net:,}'
        stats(970000,30000,40000,600000)
        click('rent');submit()
        click('add');click('rent')
        assert 'مدفوع' in page.locator('#title').inner_text()
        click('close')
        stats(980000,30000,50000,600000)
        click('return');amount(31000);assert page.locator('#error').inner_text()
        amount('٥٠٠٠')
        stats(975000,25000,50000,600000)
        click('return');submit()
        assert 'رجع بالكامل' in page.locator('#panel').inner_text()
        stats(950000,0,50000,600000)
        click('deposit');amount(1000);click('contract');click('close')
        click('tab:1');click('extra:0');amount(3000);click('close')
        stats(954000,1000,50000,600000)
        click('extra:0');page.locator('select').select_option(index=3);amount(1000);click('close')
        stats(955000,1000,51000,600000)
        click('new:1')
        page.locator('[name=name]').fill('ماكينة جديدة')
        page.locator('[name=seller]').fill('مورد')
        amount(500000)
        click('pay:0');amount(100000)
        page.reload()
        stats(1055000,1000,51000,1000000)
        click('tab:2');click('tab:3');click('expense')
        page.locator('[name=desc]').fill('كهرباء')
        amount(500)
        click('report');click('all');click('close')
        stats(1055500,1000,51500,1000000)
        click('reset');submit()
        stats(970000,30000,40000,600000)
        for width in [320,360,390,420,680,820,1024,1440]:
            page.set_viewport_size({'width':width,'height':845})
            assert page.evaluate('document.body.scrollWidth')==width
        assert not errors,errors
        print('PASS',w,url)
