import test from 'node:test'
import assert from 'node:assert/strict'
import { moveWidget, readWidgetLayout, layoutPayload } from '../src/lib/popitry-web-widget-layout.ts'
const defaults=['hero','rail','cart']
test('layout handles missing flags and explicit false without reviving hidden widgets',()=>{
  assert.deepEqual(readWidgetLayout({},defaults),{order:defaults,showHero:true,showFeaturedProducts:true,showCategories:true,showRecentProducts:true,heroProductId:"",heroSideProductId:"",featuredProductIds:[],homeCategoryIds:[],useCmsHeroImageLink:false})
  assert.deepEqual(readWidgetLayout({webWidgetOrder:['cart','not-a-widget','cart'],showHero:false,showFeaturedProducts:false},defaults),{order:['cart'],showHero:false,showFeaturedProducts:false,showCategories:true,showRecentProducts:true,heroProductId:"",heroSideProductId:"",featuredProductIds:[],homeCategoryIds:[],useCmsHeroImageLink:false})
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
  assert.deepEqual(layoutPayload({order:['cart'],showHero:false,showFeaturedProducts:true,showCategories:true,showRecentProducts:true,heroProductId:"",heroSideProductId:"",featuredProductIds:[],homeCategoryIds:[],useCmsHeroImageLink:false}),{homeHeader:{webWidgetOrder:['cart'],showHero:false,showFeaturedProducts:true,showCategories:true,showRecentProducts:true,heroProductId:"",heroSideProductId:"",featuredProductIds:[],homeCategoryIds:[],useCmsHeroImageLink:false}})
})

test('exact reference layout starts with optional legacy widgets hidden and all source sections visible',()=>{
  assert.deepEqual(readWidgetLayout({},defaults,[]),{order:[],showHero:true,showFeaturedProducts:true,showCategories:true,showRecentProducts:true,heroProductId:"",heroSideProductId:"",featuredProductIds:[],homeCategoryIds:[],useCmsHeroImageLink:false})
  assert.deepEqual(readWidgetLayout({webWidgetOrder:['cart'],showCategories:false,showRecentProducts:false,heroProductId:"",heroSideProductId:""},defaults,[]),{order:['cart'],showHero:true,showFeaturedProducts:true,showCategories:false,showRecentProducts:false,heroProductId:"",heroSideProductId:"",featuredProductIds:[],homeCategoryIds:[],useCmsHeroImageLink:false})
})
test('reference category and recent controls are part of the scoped payload',()=>{
  assert.deepEqual(layoutPayload({order:[],showHero:true,showFeaturedProducts:true,showCategories:false,showRecentProducts:false,heroProductId:"",heroSideProductId:"",featuredProductIds:[],homeCategoryIds:[],useCmsHeroImageLink:false}),{homeHeader:{webWidgetOrder:[],showHero:true,showFeaturedProducts:true,showCategories:false,showRecentProducts:false,heroProductId:"",heroSideProductId:"",featuredProductIds:[],homeCategoryIds:[],useCmsHeroImageLink:false}})
})

test('CMS hero image and CTA link opt-in is strictly boolean, disabled by default',()=>{
  for (const value of [undefined, null, false, "true", 1, {}]) {
    const layout = readWidgetLayout({useCmsHeroImageLink:value},defaults,[])
    assert.equal(layout.useCmsHeroImageLink,false)
    assert.equal(layoutPayload(layout).homeHeader.useCmsHeroImageLink,false)
  }
  const layout = readWidgetLayout({useCmsHeroImageLink:true,heroProductId:"p1",showHero:false,featuredProductIds:["p2"],homeCategoryIds:["c1"]},defaults,[])
  assert.equal(layout.useCmsHeroImageLink,true)
  assert.equal(layoutPayload(layout).homeHeader.useCmsHeroImageLink,true)
  assert.equal(layoutPayload(layout).homeHeader.heroProductId,"p1")
  assert.equal(layoutPayload(layout).homeHeader.showHero,false)
  assert.deepEqual(layoutPayload(layout).homeHeader.featuredProductIds,["p2"])
})
