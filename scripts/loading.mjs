// Render placeholders into the actual content slots so they appear before app.js arrives.
const line = (width = 70) => '<i class="sk-line" style="--w:'+width+'%"></i>';
const block = (kind, body) => '<div class="sk-'+kind+'" data-skeleton aria-hidden="true">'+body+'</div>';
const repeat = (count, render) => Array.from({length:count}, (_,i)=>render(i)).join('');

function placeholder(kind, columns) {
  switch (kind) {
    case 'table':
      return repeat(5,r=>'<tr data-skeleton aria-hidden="true">'+repeat(columns,c=>
        '<td>'+line([68,49,76,56][(r+c)%4])+(c===0?line(42):'')+'</td>')+'</tr>');
    case 'chips': return block(kind,repeat(3,()=>'<i></i>'));
    case 'bars': return block(kind,repeat(4,i=>'<div><span>'+line([62,53,70,58][i])+line(47)
      +'</span><span>'+line(48)+line(72)+'</span>'+line([78,56,93,68][i])+'</div>'));
    case 'overview': return block(kind,repeat(4,()=>line(100)));
    case 'plot': return block(kind,line(36)+'<div class="sk-grid"></div>'+line(28));
    case 'matrix': return block(kind,repeat(4,()=>'<div>'+repeat(4,()=>line(62))+'</div>'));
    case 'cards': return repeat(4,i=>block(kind,line(52+i*4)+line(84)+line(65)));
    case 'total': return block(kind,line(55)+line(78));
    case 'picker': return block(kind,repeat(5,()=>'<div>'+line(48)+line(72)+'</div>'));
    default: throw new Error('Unknown loading placeholder '+kind);
  }
}

export function renderPlaceholders(html, web) {
  return html.replace(/<!--loading:([a-z]+)(?: (\d+))?-->/g,(_,kind,columns)=>
    web ? placeholder(kind,Number(columns)) : '');
}
