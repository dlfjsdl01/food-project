import {readFileSync} from 'node:fs'
import path from 'node:path'
import postcss from 'postcss'
import tailwind from '@tailwindcss/postcss'
// Compile the real components and Tailwind styles. Only the network actions and Next router are stubbed.
const css = await postcss([tailwind({optimize:false})]).process(readFileSync('app/globals.css','utf8'),{from:path.resolve('app/globals.css')})
const js = await Bun.build({entrypoints:['e2e/device.fixture.jsx'],target:'browser',minify:true,define:{'process.env.NODE_ENV':'"production"'},plugins:[{
 name:'local-only',
 setup(b){
 b.onResolve({filter:/^(?:@\/app\/(?:supply|news|login)\/actions|next\/(?:link|navigation))$/},args=>({path:args.path,namespace:'test-stub'}))
 b.onLoad({filter:/.*/,namespace:'test-stub'},()=>({loader:'jsx',contents:`
export default function Link({href,...props}){ return <a href={href} {...props}/> }
export const useRouter=()=>({refresh(){},push(){}})
export async function reviewNews(data){return {code:data.get("note")==="재검토" ? "saved" : "failed"}}
export async function signIn(){}
export async function toggleNewsFavorite(){}
export async function saveSupply(){}
export async function signOut(){}
`}))
 }
}]})
if(!js.success)throw new Error(js.logs.join('\n'))
process.stdout.write('<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>'+css.css+'</style></head><body><div id="root"></div><script>'+(await js.outputs[0].text()).replaceAll('</script','<\\/script')+'</script></body></html>')
