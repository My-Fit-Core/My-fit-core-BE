"""Run with Python Playwright, Chromium and Edge. All HTTP responses use local fixtures."""
import base64
import argparse
import json
import tempfile
import shutil
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from mimetypes import guess_type
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1] / 'public' / 'web-closet-account'
SITE = 'http://localhost:3000'
STORE = 'https://fixture.supabase.co/storage/v1/object/'
PNG = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAE0lEQVR4nGNsaGhggAEmOAsvBwBMBAGIxu9UaAAAAABJRU5ErkJggg==')

def run(representative_jpeg=None, screenshots=None):
    def capture(page,name):
        if screenshots:
            screenshots.mkdir(exist_ok=True,parents=True)
            page.evaluate('document.fonts.ready')
            page.screenshot(path=screenshots/(name+'.png'))
    posts, selected, completed, writes = [], [], [], []
    versions, setup = {}, []
    image = {'url': STORE+'sign/closet-private/test.png'}
    garments = [{'id': str(i), 'attributes': {'category':'top'}, 'image':image} for i in range(2)]
    sdk = """window.supabase={createClient:()=>({auth:{
      getSession:async()=>({data:{session:sessionStorage.out?null:{user:{id:'owner'},access_token:'fixture'}}}),
      signInWithOAuth:async request=>{window.loginRequest=request;return {}},
      onAuthStateChange:()=>{},signOut:async()=>{sessionStorage.out='1';return {}}
    }})};"""

    def route(r):
        u = urlsplit(r.request.url)
        path, method = u.path, r.request.method
        def send(value, status=200):
            r.fulfill(status=status, json=value)
        if u.hostname == 'fixture.supabase.co':
            if method == 'PUT': writes.append(path)
            return r.fulfill(status=200,body=PNG,content_type='image/png',headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'*','Access-Control-Allow-Methods':'GET,PUT,OPTIONS'})
        if u.hostname != 'localhost': return r.abort()
        if path.startswith('/web-closet-account/'):
            name = path.removeprefix('/web-closet-account/') or 'index.html'
            if name=='supabase.js': return r.fulfill(body=sdk,content_type='text/javascript')
            return r.fulfill(path=ROOT/name)
        if path=='/api/web-closet-config': return send({'url':'https://fixture.supabase.co','key':'sb_publishable_fixture'})
        p=path.removeprefix('/api/v1')
        body=r.request.post_data_json if r.request.post_data else None
        if p=='/me':
            if method=='PATCH': assert body=={'ai_notice_accepted':True}
            return send({'id':'owner','onboarding_completed':bool(setup),'ai_notice_accepted_at':None})
        if p=='/me/aesthetics':
            assert body['preferences']==[{'aesthetic_id':'style','role':'main'},{'aesthetic_id':'sport','role':'sub'}]
            return send({})
        if p=='/me/onboarding': setup.append(body['completed']); return send({'completed':True})
        if p=='/aesthetics': return send({'items':[{'id':'style','display_name':'미니멀'},{'id':'sport','display_name':'스포티'},{'id':'classic','display_name':'클래식'},{'id':'casual','display_name':'캐주얼'}]})
        if p=='/garments': return send({'items':garments,'next_cursor':None})
        if p.startswith('/garments/'): return send(garments[int(p.split('/')[-1])])
        if p=='/me/posts': return send({'items':posts,'next_cursor':None})
        if p=='/feed':
            assert method=='POST' and body['visibility']=='private'
            selected.append(body['garment_ids']); return send({'id':'post'},201)
        if p=='/feed/post/media': return send({'media_id':'media','upload':{'url':STORE+'upload/sign/feed-private/preview','headers':{'Content-Type':'image/png'}}},201)
        if p.endswith('/media/media/complete-upload'):
            completed.append(r.request.headers['idempotency-key'])
            if len(completed)==1: return send({'error':{'code':'STORAGE_UNAVAILABLE'}},503)
            posts.append({'visibility':'private','media':[image],'linked_items':selected[0]})
            return send(posts[0])
        if p=='/garment-batches': return send({'batch':{'id':'batch','status':'awaiting_upload'},'upload':{'url':STORE+'upload/sign/closet-private/source','headers':{'Content-Type':'image/png'}}},201)
        if p=='/garment-batches/batch/complete-upload': return send({'status':'uploaded'})
        if p=='/garment-batches/batch/analysis-jobs': return send({'id':'job'},202)
        if p=='/analysis-jobs/job': return send({'status':'partial_failed'})
        if p.endswith('/drafts'): return send({'items':[{'id':'item','current_attributes':{'category':None},'image':image,'version':1,'status':'predicted'}]})
        if p=='/garment-drafts/item':
            assert body=={'expected_version':1,'attributes':{'category':'bottom'}}
            return send({'version':2,'current_attributes':body['attributes']})
        if p.endswith('/confirm'):
            versions.update(body['draft_versions']);return send({'garments':[garments[0]]},201)
        raise AssertionError((method,path))

    with sync_playwright() as pw:
        browser=pw.chromium.launch(channel='msedge')
        page=browser.new_page(viewport={'width':375,'height':760})
        page.route('**/*',route)
        page.goto(SITE+'/web-closet-account/')
        expect(page.locator('#finish')).to_be_disabled()
        page.locator('#firstStyle').select_option('style')
        page.locator('#extraStyles input[value=sport]').check()
        page.locator('#extraStyles input[value=classic]').check()
        expect(page.locator('#extraStyles input[value=casual]')).to_be_disabled()
        page.locator('#extraStyles input[value=classic]').uncheck()
        capture(page,'03-onboarding')
        page.locator('#finish').click()
        expect(page.locator('#clothes button')).to_have_count(2)
        page.locator('#register summary').click()
        page.locator('#file').set_input_files({'name':'coat.png','mimeType':'image/png','buffer':PNG})
        page.locator('#upload').click()
        expect(page.locator('#status')).to_contain_text('동의')
        assert not writes
        page.locator('#consent').check()
        page.locator('#upload').click()
        page.locator('#candidates select').select_option('bottom')
        page.locator('#confirmItems').click()
        expect(page.locator('#registrationStatus')).to_contain_text('1벌')
        assert versions=={'item':2}
        for tile in page.locator('#clothes button').all(): tile.click()
        page.locator('#preview').click()
        expect(page.locator('#cover')).to_be_visible()
        page.locator('#saveDraft').click()
        expect(page.locator('#status')).to_contain_text('503')
        page.reload()
        page.locator('#saveDraft').click()
        expect(page.locator('#posts figure')).to_have_count(1)
        assert selected==[['0','1']] and len(writes)==2 and len(completed)==2 and completed[0]==completed[1]
        page.locator('#logout').click()
        expect(page.locator('#kakao')).to_be_visible()
        page.locator('#kakao').click()
        assert page.evaluate('window.loginRequest')=={
            'provider':'kakao','options':{'redirectTo':SITE+'/web-closet-account/',
            'queryParams':{'scope':'profile_nickname profile_image'}}}
        page.goto(SITE+'/web-closet-account/?error=access_denied')
        expect(page.locator('#status')).to_contain_text('로그인을 마치지 못했습니다')
        assert '?' not in page.url
        page.evaluate("sessionStorage.removeItem('out')")
        page.route('**/api/v1/me',lambda r:r.fulfill(json={'id':'another-account','onboarding_completed':True}))
        page.reload()
        expect(page.locator('#status')).to_contain_text('소유자가 다릅니다')
        expect(page.locator('#library')).to_be_hidden()
        browser.close()
        extension=ROOT.parents[2]/'demo-app'/'chrome-closet'
        for asset in (ROOT/'entry').iterdir():
            assert asset.read_bytes()==(extension/'entry'/asset.name).read_bytes(),asset.name
        # Extension-initiated navigation may precede Playwright route interception.
        onboarding_ready=threading.Event()
        pending_checked=threading.Event()
        class AccountFixture(BaseHTTPRequestHandler):
            def log_message(self,*args): pass
            def do_PUT(self):
                if self.headers.get('Authorization')!='Bearer fixture-account': return self.send_error(401)
                body=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                if self.path=='/api/v1/me/aesthetics':
                    assert body=={'preferences':[{'aesthetic_id':'style','role':'main'},{'aesthetic_id':'sport','role':'sub'}]}
                    self.send_response(204);self.end_headers();return
                assert self.path=='/api/v1/me/onboarding'
                assert body=={'completed':True,'tutorial_seen':False,'knows_aesthetic':True}
                onboarding_ready.set()
                self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers()
                self.wfile.write(b'{"completed":true}')
            def do_GET(self):
                path=urlsplit(self.path).path
                if path.startswith('/web-closet-account/'):
                    name=path.removeprefix('/web-closet-account/') or 'index.html'
                    data=sdk.encode() if name=='supabase.js' else (ROOT/name).read_bytes()
                    mime=guess_type(name)[0] or 'application/octet-stream'
                else:
                    if path=='/api/web-closet-session' and self.headers.get('Authorization')!='Bearer fixture-account':
                        self.send_error(401);return
                    if path=='/api/web-closet-session' and not onboarding_ready.is_set():
                        self.send_response(403);self.send_header('Content-Type','application/json');self.end_headers()
                        self.wfile.write(b'{"error":{"code":"ONBOARDING_REQUIRED"}}');pending_checked.set();return
                    responses={'/api/web-closet-config':{'url':'https://fixture.supabase.co','key':'sb_publishable_fixture'},
                               '/api/web-closet-session':{'id':'owner'},
                               '/api/v1/me':{'id':'owner','onboarding_completed':True},
                               '/api/v1/aesthetics':{'items':[{'id':'style','display_name':'미니멀'},{'id':'sport','display_name':'스포티'}]},'/api/v1/garments':{'items':[]},'/api/v1/me/posts':{'items':[]}}
                    if path not in responses: self.send_error(404);return
                    data=json.dumps(responses[path]).encode();mime='application/json'
                self.send_response(200);self.send_header('Content-Type',mime)
                self.end_headers();self.wfile.write(data)

        with ThreadingHTTPServer(('127.0.0.1',0),AccountFixture) as server, tempfile.TemporaryDirectory() as profile:
            threading.Thread(target=server.serve_forever,daemon=True).start()
            target='http://localhost:'+str(server.server_port)+'/web-closet-account/'
            extension=Path(shutil.copytree(extension,Path(profile)/'extension'))
            for filename in ['account-site.js','manifest.json']:
                f=extension/filename
                f.write_text(f.read_text(encoding='utf-8').replace('localhost:3000','localhost:'+str(server.server_port)),encoding='utf-8')
            ctx=pw.chromium.launch_persistent_context(str(Path(profile)/'browser'),channel='chromium',args=[
                '--disable-extensions-except='+str(extension),'--load-extension='+str(extension)])
            sw=ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
            panel=ctx.new_page()
            panel.set_viewport_size({'width':375,'height':760})
            panel.goto(sw.url.rsplit('/',1)[0]+'/panel.html')
            capture(panel,'01-splash')
            expect(panel.locator('#signIn')).to_be_visible()
            expect(panel.locator('#start')).to_be_hidden()
            expect(panel.locator('#splash')).to_be_hidden()
            for width in (320,375,430):
                panel.set_viewport_size({'width':width,'height':760})
                assert panel.evaluate('document.documentElement.scrollWidth<=innerWidth')
            panel.set_viewport_size({'width':375,'height':760})
            capture(panel,'02-login')
            original_url=panel.url
            def open_login():
                with ctx.expect_page() as opened:
                    panel.locator('#signIn').click()
                popup=opened.value
                popup.wait_for_url(target+'*')
                expect(panel.locator('#loginStatus')).to_contain_text('인증 창')
                record=sw.evaluate("async()=> (await chrome.storage.session.get('closet-login-window'))['closet-login-window']")
                assert sw.evaluate("async id=>(await chrome.windows.get(id)).type",record['windowId'])=='popup'
                return popup
            cancelled=open_login()
            cancelled.close()
            expect(panel.locator('#loginStatus')).to_be_empty()
            expect(panel.locator('#start')).to_be_hidden()
            login=open_login()
            panel.locator('#signIn').click()
            assert sw.evaluate("async()=>(await chrome.windows.getAll({windowTypes:['popup']})).length")==1
            login.evaluate("""()=>{localStorage.setItem('mafico-web-closet-auth',JSON.stringify({
                access_token:'fixture-account',expires_at:Date.now()/1000+3600}));window.dispatchEvent(new Event('mafico-auth-change'))}""")
            assert pending_checked.wait(5)
            expect(panel.locator('#start')).to_be_hidden()
            if not login.is_closed(): login.wait_for_event('close')
            expect(panel.locator('#setup')).to_be_visible()
            expect(panel.locator('#finish')).to_be_disabled()
            assert sw.evaluate("async()=>!(await currentClosetSession())")
            panel.reload()
            panel.locator('#firstStyle').select_option('style')
            panel.locator('#extraStyles input[value=sport]').check()
            capture(panel,'03-onboarding')
            panel.locator('#finish').click()
            expect(panel.locator('#start')).to_be_visible()
            expect(panel.locator('#setup')).to_be_hidden()
            assert onboarding_ready.is_set()
            assert panel.url==original_url
            selected_photo=representative_jpeg.read_bytes() if representative_jpeg else PNG
            mime='image/jpeg' if representative_jpeg else 'image/png'
            source='data:'+mime+';base64,'+base64.b64encode(selected_photo).decode()
            panel.evaluate("""src=>chrome.storage.local.set({'item-owned-test':{
                id:'test',storageKey:'item-owned-test',name:'시험용 옷',group:'owned',
                url:'https://example.com/coat',src,attributes:{}}})""",source)
            panel.locator('[data-view=owned]').click()
            with ctx.expect_page() as launch:
                panel.get_by_role('button',name='계정 옷장에 등록').click()
            account=launch.value
            try:
                expect(account.locator('#inputPhoto')).to_be_visible(timeout=8000)
            except AssertionError:
                print('Tab',account.url.split('#')[0], 'status',account.locator('body').inner_text()[:350])
                print('Runtime',account.evaluate("typeof window.chrome?.runtime"),'pending',sw.evaluate("async()=>Object.keys(await chrome.storage.session.get(null)).length"))
                ctx.close();server.shutdown()
                raise
            received=account.locator('#file').evaluate('async input=>Array.from(new Uint8Array(await input.files[0].arrayBuffer()))')
            assert bytes(received)==selected_photo
            assert len(writes)==2
            account.evaluate("""()=>{localStorage.removeItem('mafico-web-closet-auth');window.dispatchEvent(new Event('mafico-auth-change'))}""")
            expect(panel.locator('#signIn')).to_be_visible()
            expect(panel.locator('#extract')).to_be_hidden()
            returning=open_login()
            returning.evaluate("""()=>{localStorage.setItem('mafico-web-closet-auth',JSON.stringify({
                access_token:'fixture-account',expires_at:Date.now()/1000+3600}));window.dispatchEvent(new Event('mafico-auth-change'))}""")
            if not returning.is_closed(): returning.wait_for_event('close')
            expect(panel.locator('#setup')).to_be_hidden()
            expect(panel.locator('#start')).to_be_visible()
            ctx.close();server.shutdown()
    print('PASS: extension handoff, onboarding, consent, upload, review, closet, private collage, retry, logout')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--representative-jpeg',type=Path,help='확장에서 계정 탭으로 보낼 기존 단독컷')
    parser.add_argument('--screenshots',type=Path,help='로그인 화면 시험 캡처 폴더')
    args=parser.parse_args()
    run(args.representative_jpeg,args.screenshots)
