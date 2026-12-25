const fs = require("node:fs");
const schemas = {}, paths = {};
const str = {type:"string"}, num = {type:"integer",format:"int64"};
const ref = name => ({$ref:"#/components/schemas/"+name});
const array = name => ({type:"array",items:ref(name)});
const object = properties => ({type:"object",properties,required:Object.keys(properties)});
const json = schema => ({"application/json":{schema}});
schemas.Error = object({error:str});
schemas.Event = object({status:str,actor:str,transaction:str,block:num});
schemas.Deal = object({id:num,title:str,seller:str,buyer:str,amountWei:str,status:str,history:array("Event")});
schemas.Profile = object({address:str,name:str});
schemas.Message = object({id:num,author:str,name:str,body:str,sent:num});
schemas.Summary = object({total:num,byStatus:{type:"object",additionalProperties:num},lockedWei:str,receivedWei:str,refundedWei:str});
function route(method,path,summary,result,auth=false,body,query,code=200){
  const op={summary,tags:[path.split("/")[1]],parameters:[],responses:{
    [code]:{description:"Успешно",...(result?{content:json(result)}:{})},
    default:{description:"Ошибка запроса или сервиса",content:json(ref("Error"))}
  }};
  if(auth) op.security=[{Bearer:[]}];
  if(path.includes("{id}")) op.parameters.push({name:"id",in:"path",required:true,schema:{...num,minimum:1}});
  if(query) op.parameters.push({name:query,in:"query",schema:query==="after"?num:str});
  if(body) op.requestBody={required:true,content:json({...object(body),additionalProperties:false})};
  (paths[path]??={})[method]=op;
}
route("get","/health","Готовность PostgreSQL и синхронизации",object({ready:{type:"boolean"},nextBlock:num}));
route("get","/config","Параметры контракта",object({contract:str,arbiter:str,chainId:num}));
route("get","/deals","Сделки по адресу участника",array("Deal"),false,null,"account");
route("get","/deals/{id}","Сделка с историей",ref("Deal"));
route("post","/auth/challenge","Одноразовое сообщение для подписи на 5 минут",object({message:str,nonce:str,expires:num}),false,{address:str});
route("post","/auth/login","Вход по подписи personal_sign",object({token:str,address:str,expires:num}),false,{nonce:str,signature:str});
route("post","/auth/logout","Завершить сессию",null,true,null,null,204);
route("get","/me","Мой профиль",ref("Profile"),true);
route("put","/me","Изменить имя",ref("Profile"),true,{name:{...str,minLength:1,maxLength:50}});
route("get","/me/summary","Мои сделки и суммы в wei",ref("Summary"),true);
route("get","/deals/{id}/messages","До 50 сообщений после курсора",array("Message"),true,null,"after");
route("post","/deals/{id}/messages","Отправить сообщение",object({id:num}),true,{body:{...str,minLength:1,maxLength:2000}},null,201);
const spec={openapi:"3.0.3",info:{title:"SafeDeal API",version:"1.0.0",description:"Подпишите message через signer.signMessage. Передайте token через Authorize. Суммы в wei передаются строками."},servers:[{url:"/api"}],paths,components:{schemas,securitySchemes:{Bearer:{type:"http",scheme:"bearer"}}}};
fs.writeFileSync("internal/httpapi/openapi.json",JSON.stringify(spec,null,2)+"\n");
