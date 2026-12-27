import test from 'node:test'
import assert from 'node:assert/strict'
import { moveWidget, readWidgetLayout, layoutPayload } from '../src/lib/popitry-web-widget-layout.ts'
const defaults=['hero','rail','cart']
test('layout handles missing flags and explicit false without reviving hidden widgets',()=>{
  assert.deepEqual(readWidgetLayout({},defaults),{order:defaults,showHero:true,showFeaturedProducts:true})
  assert.deepEqual(readWidgetLayout({webWidgetOrder:['cart','not-a-widget','cart'],showHero:false,showFeaturedProducts:false},defaults),{order:['cart'],showHero:false,showFeaturedProducts:false})
  assert.deepEqual(readWidgetLayout({webWidgetOrder:[]},defaults).order,[])
})
test('pointer and keyboard widget movement is deterministic and never inserts unknown or duplicate widgets',()=>{
  assert.deepEqual(moveWidget(defaults,'hero','cart'),['rail','cart','hero'])
  assert.deepEqual(moveWidget(defaults,'cart','hero'),['cart','hero','rail'])
  assert.deepEqual(moveWidget(defaults,'missing','hero'),defaults)
  assert.deepEqual(moveWidget(defaults,'hero','missing'),defaults)
  assert.deepEqual(defaults,['hero','rail','cart'])
})
test('widget-only save payload cannot modify general, payment or maintenance settings',()=>{
  assert.deepEqual(layoutPayload({order:['cart'],showHero:false,showFeaturedProducts:true}),{homeHeader:{webWidgetOrder:['cart'],showHero:false,showFeaturedProducts:true}})
})
