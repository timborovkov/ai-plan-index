const guideWorkspace = document.querySelector('.workspace-columns');
const guidePanes = new Map(Array.from(document.querySelectorAll('.workspace-pane'), pane=>[pane.id,pane]));
const guideNavLinks = document.querySelectorAll('.section-tabs a[href^="#"], #moreViews a[href^="#"]');
const guideMore = $('moreViews');
const guideMoreLabel = $('moreLabel');
const guideModelTabs = $('modelViews');
const guideModelPanels = new Map(Array.from(guideModelTabs.querySelectorAll('[aria-controls]'), button=>[button.getAttribute('aria-controls'),button]));
const guideDesktop = window.matchMedia('(min-width: 1100px)');
const guideRail = $('chartRail');
const guideChart = $('usage-chart');
let guideView = 'compare';

function showGuideModelPanel(panelId) {
  for(const [id,button] of guideModelPanels) {
    button.setAttribute('aria-pressed',String(id===panelId));
    $(id).hidden=id!==panelId;
  }
}

function showComparisonFigure(name) {
  $('comparisonSpread').dataset.figure=name;
  $('showValues').setAttribute('aria-pressed',String(name==='values'));
  $('showScorePlot').setAttribute('aria-pressed',String(name==='score'));
  if(name==='score') positionScoreLabels();
}
$('showValues').addEventListener('click',()=>showComparisonFigure('values'));
$('showScorePlot').addEventListener('click',()=>showComparisonFigure('score'));
new IntersectionObserver(([entry])=>{
  document.querySelector('.comparison-dock').classList.toggle('intro-visible',entry.isIntersecting);
}).observe(document.querySelector('.intro-tools'));

function placeGuideChart() {
  const featured=guideView==='compare';
  const floating=!featured&&guideDesktop.matches;
  const destination=featured?$('featuredChart'):guideRail;
  if(guideChart.parentElement!==destination) destination.append(guideChart);
  guideWorkspace.dataset.chartFloating=String(floating);
  guideRail.hidden=!floating;
}

function applyGuideHash({navigate=false}={}) {
  let hash=window.location.hash.slice(1);
  if(hash==='deepseek') {
    $('budgetQuery').value='DeepSeek';
    $('budgetProvider').value='';
    updateBudgetModels();
    $('budgetModel').value='';
    history.replaceState(history.state,'','#budget');
    hash='budget';
    queueMicrotask(filterBudget);
  }
  const chartRoute=hash==='usage-chart';
  const modelPanel=guideModelPanels.has(hash);
  const previous=guideView;
  const oldFocus=document.activeElement;
  const focusWasInMenu=guideMore.open&&guideMore.contains(oldFocus);
  guideView=modelPanel?'rates':guidePanes.has(hash)?hash:'compare';
  for(const [id,pane] of guidePanes) pane.hidden=id!==guideView;
  $('guideIntro').hidden=guideView!=='compare';
  for(const anchor of guideNavLinks) {
    if(anchor.getAttribute('href')==='#'+guideView) anchor.setAttribute('aria-current','page');
    else anchor.removeAttribute('aria-current');
  }
  guideMore.dataset.current=String(Boolean(guideMore.querySelector('[aria-current="page"]')));
  guideMore.open=false;
  if(modelPanel||hash==='rates') showGuideModelPanel(modelPanel?hash:'tokenPanel');
  placeGuideChart();
  if(chartRoute) {
    showComparisonFigure('values');
    requestAnimationFrame(()=>{
      if(window.location.hash!=='#usage-chart') return;
      guideChart.scrollIntoView({block:'start'});
      $('chartHeading').focus({preventScroll:true});
    });
  } else if(navigate||previous!==guideView) {
    window.scrollTo({top:0,behavior:'instant'});
    if(focusWasInMenu||(previous!==guideView&&guidePanes.get(previous).contains(oldFocus))) {
      const heading=guidePanes.get(guideView).querySelector('h2');
      if(heading) {
        heading.tabIndex=-1;
        heading.focus({preventScroll:true});
      }
    }
  }
}

function navigateGuideView(route) {
  if(route!=='usage-chart'&&!guidePanes.has(route)&&!guideModelPanels.has(route)) return;
  const hash='#'+route;
  if(window.location.hash!==hash) window.history.pushState(null,'',hash);
  applyGuideHash({navigate:true});
}

document.addEventListener('click',event=>{
  const anchor=event.target.closest('a[href^="#"]');
  const route=anchor?.getAttribute('href').slice(1);
  if((guidePanes.has(route)||guideModelPanels.has(route)||route==='usage-chart')
    &&!event.defaultPrevented&&event.button===0&&!event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey) {
    event.preventDefault();
    navigateGuideView(route);
  } else if(guideMore.open&&!guideMore.contains(event.target)) guideMore.open=false;
});
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&guideMore.open) {
    event.preventDefault();
    guideMore.open=false;
    guideMoreLabel.focus();
  }
});
guideModelTabs.addEventListener('click',event=>{
  const id=event.target.closest('[aria-controls]')?.getAttribute('aria-controls');
  if(guideModelPanels.has(id)) navigateGuideView(id);
});
guideDesktop.addEventListener('change',placeGuideChart);
window.addEventListener('hashchange',()=>applyGuideHash());
applyGuideHash();
