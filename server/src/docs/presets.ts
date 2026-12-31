import type { DocMode } from '../ai/ai.dto';

export interface BuiltinPreset {
  id: string;
  name: string;
  mode: DocMode;
  content: string;
}

export const BUILTIN_PRESETS: BuiltinPreset[] = [
  {
    id: 'network',
    name: '企业网络拓扑',
    mode: 'dsl',
    content: `# 企业网络拓扑示例：分层横排 + 区域框 + 单边多端口
title: 企业核心网络拓扑

user: 互联网用户 (cloud, blue)
fw: 边界防火墙 (amber)
  top: wan
  bottom: dmz_out, lan_out
  right: log
audit: 审计日志 (slate)

lb: 负载均衡 Nginx (blue)
  bottom: p1, p2, p3

web1: Web-01
web2: Web-02
web3: Web-03

db_m: 主库 MySQL (cylinder, green)
db_s: 从库 MySQL (cylinder, green)

row: user
row: _, fw, audit

group DMZ 隔离区 (blue):
  row: lb
  row: web1, web2, web3

group 核心内网区 (green):
  row: db_m, db_s

user -> fw.wan : HTTPS 443
fw.log -.-> audit.left : Syslog
fw.dmz_out ==> lb.top
lb.p1 -> web1.top
lb.p2 -> web2.top
lb.p3 -> web3.top
web1, web2, web3 -> db_m.top
db_m.right -.-> db_s.left : 主从同步
`,
  },
  {
    id: 'flowchart',
    name: '业务审批流程',
    mode: 'dsl',
    content: `# 业务流程图示例：对称分支 + 右侧回流不破坏主干排版
title: 费用报销审批流程

start: 提交报销申请 (pill, blue)
auto: 规则自动校验
check: 金额 > 5000? (diamond, amber)
mgr: 部门经理审批
vp: 财务总监复审
ok: 是否通过? (diamond, amber)
reject: 驳回修改 (red)
pay: 财务打款 (green)
end: 流程结束 (pill, slate)

row: start
row: auto
row: check
row: mgr, vp
row: _, ok, reject
row: pay
row: end

start -> auto
auto -> check
check.left -> mgr.top : 否
check.right -> vp.top : 是
mgr.bottom, vp.bottom -> ok.top
ok.bottom -> pay.top : 通过
ok.right -> reject.left : 不通过
reject.top -.-> start.right : 重新提交
pay -> end
`,
  },
  {
    id: 'markdown',
    name: 'Markdown 技术方案',
    mode: 'markdown',
    content: `# 系统上线架构说明

本文档演示如何在标准 Markdown 中直接通过 \`mdtopo\` 代码块嵌入架构图与流程图。

## 1. 服务部署拓扑

| 层级 | 组件 | 说明 |
| --- | --- | --- |
| 入口层 | API 网关 | 统一鉴权、限流与路由转发 |
| 服务层 | 订单 / 库存 / 支付 | 无状态微服务集群 |
| 缓存层 | Redis 集群 | 热点数据与分布式锁 |

\`\`\`mdtopo
gw: API 网关 (blue)
  bottom: p1, p2, p3
api1: 订单服务
api2: 库存服务
api3: 支付服务
redis: Redis 缓存 (cylinder, red)

row: gw
group 微服务集群 (blue):
  row: api1, api2, api3
row: redis

gw.p1 -> api1.top
gw.p2 -> api2.top
gw.p3 -> api3.top
api1, api2, api3 -> redis
\`\`\`

## 2. 发布流水线

\`\`\`mdtopo
build: 构建镜像 (pill, blue)
test: 自动化测试
pass: 测试通过? (diamond, amber)
prod: 生产发布 (green)
fix: 修复代码 (red)

row: build, test, pass, prod
row: _, _, fix, _

build -> test
test -> pass
pass.right -> prod.left : 是
pass.bottom -> fix.top : 否
fix.left -.-> build.bottom : 重新构建
\`\`\`
`,
  },
];
