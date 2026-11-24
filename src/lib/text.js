// 纯文本工具：CQ 转义、JSON 字符串去引号、OneBot 消息段转文字。无 bot/state/fs 依赖。
import { voiceTextOf } from '../voice-lib.js';
import { forwardIdFromData } from '../forward.js';
import { sanitizeMediaSummary } from './media-segments.js';

// 防止底层网关把文本中的 [CQ: 当作 CQ 码解析：替换为全角冒号。
export function escapeCqText(text) {
  return String(text ?? '').replace(/\[CQ:/gi, '[CQ：');
}

// 兼容模型把单条消息序列化成 JSON 字符串的情况，例如 "\"你好\"" → "你好"。
export function unquoteJsonString(value) {
  if (typeof value !== 'string') return value;
  const t = value.trim();
  if (t.startsWith('"')) {
    try {
      const parsed = JSON.parse(t);
      if (typeof parsed === 'string') return parsed;
    } catch {}
  }
  return value;
}

// QQ_FACE_NAMES（2026-11-18）：客户端不总给 raw.faceText，模型就只能看到「[表情#66]」这种方块。
// 这里补一份经典小黄脸 id→名字表，至少让她知道对面发的是爱心还是白眼。
export const QQ_FACE_NAMES = {
  0: '惊讶', 1: '撇嘴', 2: '色', 3: '发呆', 4: '得意', 5: '流泪', 6: '害羞', 7: '闭嘴', 8: '睡', 9: '大哭',
  10: '尴尬', 11: '发怒', 12: '调皮', 13: '呲牙', 14: '微笑', 15: '难过', 16: '酷', 17: '冷汗', 18: '抓狂', 19: '吐',
  20: '偷笑', 21: '可爱', 22: '白眼', 23: '傲慢', 24: '饥饿', 25: '困', 26: '惊恐', 27: '流汗', 28: '憨笑', 29: '大兵',
  30: '奋斗', 31: '咒骂', 32: '疑问', 33: '嘘', 34: '晕', 35: '折磨', 36: '衰', 37: '骷髅', 38: '敲打', 39: '再见',
  40: '擦汗', 41: '抠鼻', 42: '鼓掌', 43: '糗大了', 44: '坏笑', 45: '左哼哼', 46: '右哼哼', 47: '哈欠', 48: '鄙视', 49: '委屈',
  50: '快哭了', 51: '阴险', 52: '亲亲', 53: '吓', 54: '可怜', 55: '菜刀', 56: '西瓜', 57: '啤酒', 58: '篮球', 59: '乒乓',
  60: '咖啡', 61: '饭', 62: '猪头', 63: '玫瑰', 64: '凋谢', 65: '示爱', 66: '爱心', 67: '心碎', 68: '蛋糕', 69: '闪电',
  70: '炸弹', 71: '刀', 72: '足球', 73: '瓢虫', 74: '便便', 75: '月亮', 76: '太阳', 77: '礼物', 78: '拥抱', 79: '强',
  80: '弱', 81: '握手', 82: '胜利', 83: '抱拳', 84: '勾引', 85: '拳头', 86: '差劲', 87: '爱你', 88: 'NO', 89: 'OK',
  90: '爱情', 91: '飞吻', 92: '跳跳', 93: '发抖', 94: '怄火', 95: '转圈', 96: '磕头', 97: '回头', 98: '跳绳', 99: '挥手',
  100: '激动', 101: '街舞', 102: '献吻', 103: '左太极', 104: '右太极', 105: '双喜', 106: '鞭炮', 107: '灯笼', 108: '发财', 109: 'K歌',
  110: '购物', 111: '邮件', 112: '帅', 113: '喝彩', 114: '祈祷', 115: '爆筋', 116: '棒棒糖', 117: '喝奶', 118: '下面', 119: '香蕉',
  120: '飞机', 121: '开车', 122: '高铁', 123: '左车头', 124: '车厢', 125: '右车头', 126: '多云', 127: '下雨', 128: '钞票', 129: '熊猫',
  130: '灯泡', 131: '风车', 132: '闹钟', 133: '打伞', 134: '彩球', 135: '钻戒', 136: '沙发', 137: '纸巾', 138: '药', 139: '手枪',
  140: '青蛙', 141: '茶', 142: '眨眼睛', 143: '泪奔', 144: '无奈', 145: '卖萌', 146: '小纠结', 147: '喷血', 148: '斜眼笑', 149: 'doge',
  150: '惊喜', 151: '骚扰', 152: '笑哭', 153: '我最美', 154: '河蟹', 155: '羊驼', 156: '栗子', 157: '幽灵', 158: '蛋', 159: '马赛克',
  160: '菊花', 161: '肥皂', 162: '红包', 163: '大笑', 164: '不开心', 165: '啊', 166: '惶恐', 167: '冷漠', 168: '呃', 169: '好棒',
  170: '拜托', 171: '点赞', 172: '无聊', 173: '托脸', 174: '吃', 175: '送花', 176: '害怕', 177: '花痴', 178: '小脸一红', 179: '生气',
  180: '我不看', 181: '飙泪', 182: '我不听', 183: '灵光一闪', 184: '嗑到了', 185: '仔细分析', 186: '保护', 187: 'Calm', 188: '冒泡', 189: '气鼓鼓',
  190: '画龙点睛', 191: '喷嚏', 192: '冻成狗', 193: '偷偷看', 194: '阴险笑',
};

/** 把 face id / summary 转成可读名字；认不出返回空串。 */
export function qqFaceName(media = {}, rawText = '') {
  const t = String(rawText || media?.summary || media?.raw?.faceText || media?.raw?.faceName || '').replace(/^\//, '').trim();
  if (t) return t;
  const id = media?.faceId ?? media?.id ?? media?.raw?.faceIndex;
  if (id == null || id === '') return '';
  return QQ_FACE_NAMES[String(id)] || '';
}

export async function segmentsToText(segments, options = {}) {
  const { resolveAtName, resolveReply, includeReply = true } = options ?? {};
  // 有些 OneBot 实现直接把纯文本消息放在 message 字段里（string）
  if (typeof segments === 'string') return segments.trim();
  const out = [];
  for (const seg of segments ?? []) {
    const d = seg?.data ?? {};
    switch (seg?.type) {
      case 'text': out.push(d.text ?? ''); break;
      case 'at': {
        if (d.qq === 'all') {
          out.push('@全体成员');
        } else {
          // 优先把 @ 对象解析成群名片/昵称，解析不到再回退成 QQ 号
          let name = null;
          try { name = resolveAtName ? await resolveAtName(String(d.qq)) : null; } catch { name = null; }
          out.push(name ? `@${name}` : `@${d.qq}`);
        }
        break;
      }
      // FACE_NAME_PATCH QQ 小表情：客户端会带 raw.faceText（如 "/捂脸"），老代码只看 id 所以模型只见到 [表情264]
      case 'face': {
        const rawText = String(d?.raw?.faceText ?? d?.raw?.faceName ?? '').replace(/^\//, '').trim();
        const faceName = qqFaceName(d, rawText);
        out.push(faceName ? `[表情:${faceName}]` : (d.id != null && d.id !== '' ? `[表情#${d.id}]` : '[表情]'));
        break;
      }
      // 市场表情（mface）在部分网关实现里出现：有 summary 就用它，别让模型只看到 "[mface]"。
      case 'mface': { const n = String(d.summary ?? d?.raw?.faceName ?? '').trim() || qqFaceName(d); out.push(n ? `[表情:${n}]` : '[表情]'); break; }
      case 'image': {
        // 表情包在网络上常常也是 image 段：sub_type=1 是表情，.gif/.apng/.webp 可能只是动图。
        // 分清楚，她才不会把别人的照片当表情，也不会把自己的表情包当照片。
        const st = String(d.sub_type ?? d.subType ?? '');
        const name = String(d.file ?? d.url ?? '');
        if (st === '1') out.push('[表情包]');
        else if (/\.(gif|apng|webp)$/i.test(name)) out.push('[动图]');
        else out.push('[图片]');
        break;
      }
      case 'record': { // VOICE_PATCH
        const vt = voiceTextOf(d?.file);
        out.push(vt ? '[语音转写]' + vt : '[语音]');
        break;
      }
      case 'video': out.push('[视频]'); break;
      case 'file': out.push(`[文件${d.name ?? ''}]`); break;
      case 'reply': {
        // 引用/回复段：默认解析成「被引用人 + 原文」，让 AI 能判断这句话是对谁说的；
        // includeReply=false 时跳过该段，得到“当前消息自己的文字”（用于指令/指向性判断）。
        if (!includeReply) break;
        let replyText = '';
        if (resolveReply) {
          try {
            const info = await resolveReply(String(d.id));
            if (info?.sender || info?.text) {
              const parts = [];
              if (info.sender) parts.push(info.sender);
              if (info.text) parts.push(info.text);
              replyText = `[引用 ${parts.join('：')}]`;
            }
          } catch {}
        }
        out.push(replyText || '[引用消息]');
        break;
      }
      case 'json': out.push('[卡片消息]'); break;
      // markdown：SnowLuma 1.14.9 的线上段落是 `{type:'markdown',data:{content}}`。
      // 上游 1.14.17+（commit 1934e4e7「include text alongside received markdown」）
      // 起还会带上 `data.text`。两个形状都读，这样将来升级 SnowLuma 运行时不会退化成
      // 字面量 `[markdown]` 被喂给模型。SDK 的 KnownMessageSegment 联合里没有 markdown，
      // 所以段类型是运行时多出来的 —— 这正是 default 分支原来会命中的情况。
      case 'markdown': out.push(String(d.text ?? d.content ?? '[Markdown]')); break;
      case 'forward': {
        const fid = forwardIdFromData(d);
        out.push(fid ? `[转发消息 id=${fid}]` : '[转发消息]');
        break;
      }
      default: out.push(`[${seg?.type ?? '未知'}]`); break;
    }
  }
  return out.join('').trim();
}


// 群消息行渲染：主人的消息署名「他」，其他成员保持昵称（不改消息正文）。
export function contextLines(list, hint = null) {
  const hintOf = typeof hint === 'function' ? hint : () => '';
  return (list || [])
    .map((m) => `${m && m.isOwner ? '他' : String(m?.sender ?? '')}：${m?.text ?? ''}${hintOf(m) || ''}`)
    .join('\n') || '（无）';
}
