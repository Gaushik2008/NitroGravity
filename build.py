# Assembles src/ into a single-file index.html. Same output as build.js (which Vercel runs).
import json
rd=lambda f:open('src/'+f).read()
head=rd('head.html')
assert '</style>' in head
head=head.replace('</style>',rd('agent.css')+'\n</style>',1)
app=rd('app.js').rstrip()
assert app.endswith('})();'),'app.js must end with })(); so bridge.js can be spliced into its closure'
app=app[:-5]+'\n'+rd('bridge.js')+'\n})();'
imgs=json.dumps(json.load(open('src/imgs.json')))
out=(head+'\n'+rd('agent.html')+'\n<script>window.NG_IMGS='+imgs+';</script>\n'
 '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>\n'
 '<script>\n'+rd('sim.js')+'\n</script>\n<script>\n'+rd('workshop.js')+'\n</script>\n<script>\n'+rd('agent-core.js')+'\n</script>\n'
 '<script>\n'+app+'\n</script>\n<script>\n'+rd('agent-ui.js')+'\n</script>\n<script>\n'+rd('wsview.js')+'\n</script>\n')
open('index.html','w').write(out)
