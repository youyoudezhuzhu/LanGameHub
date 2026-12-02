import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { networkInterfaces } from 'node:os';

/** 第一个非内部 IPv4 地址：主机在内置 WebView 里（origin 是 127.0.0.1）生成邀请链接时用。
 *  多网卡时取第一个，可能与「局域网地址」设置里选中的不一致——那是原生层的展示，这里给个可用值即可。 */
export function lanAddress(): string | null {
  for (const entries of Object.values(networkInterfaces())) {
    for (const item of entries ?? []) {
      if (item.family === 'IPv4' && !item.internal) return item.address;
    }
  }
  return null;
}

export function localPeer(req: IncomingMessage): boolean {
  const ip = (req.socket.remoteAddress ?? '').replace(/^::ffff:/, '');
  if (ip === '::1' || /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip))
    return true;
  // Also accept a directly connected Android hotspot on another IPv4 subnet.
  const number = (value: string) => value.split('.').reduce((bits, part) => (bits << 8) | Number(part), 0);
  if (!/^\d+\.\d+\.\d+\.\d+$/.test(ip)) return false;
  return Object.values(networkInterfaces()).some((entries) => entries?.some((item) =>
    item.family === 'IPv4' && !item.internal &&
    (number(item.address) & number(item.netmask)) === (number(ip) & number(item.netmask)),
  ));
}

export function allowedHost(req: IncomingMessage): boolean {
  const host = req.headers.host?.toLowerCase().replace(/:\d+$/, '');
  if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return true;
  return !!host && (host === req.socket.localAddress ||
    Object.values(networkInterfaces()).some((entries) => entries?.some((item) => item.address === host)));
}

export function sameOrigin(req: IncomingMessage): boolean {
  const host = req.headers.host;
  return !!host && req.headers.origin === `http://${host}`;
}

export function isAdmin(req: IncomingMessage): boolean {
  const secret = process.env.LAN_HUB_SECRET;
  const header = req.headers.authorization;
  if (!secret || !header || req.socket.remoteAddress !== '127.0.0.1') return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
