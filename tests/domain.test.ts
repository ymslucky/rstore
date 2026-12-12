import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  createFileKey,
  extensionOf,
  fallbackNameOf,
  isManagedKey,
  metaKeyOf,
  normalizeContentType,
  sanitizeFileName,
} from '../cloud-functions/_lib/domain/file';
import { AppError, toAppError } from '../cloud-functions/_lib/domain/errors';


describe('文件名净化', () => {
  it('去掉路径分隔符与控制字符，保留中文', () => {
    assert.equal(sanitizeFileName('报价/单\\2026\u0000.pdf'), '报价单2026.pdf');
  });

  it('空值与非法字符全部退化时给出兜底名', () => {
    assert.equal(sanitizeFileName(undefined), '未命名文件');
    assert.equal(sanitizeFileName('///'), '未命名文件');
  });

  it('限制长度', () => {
    assert.equal(sanitizeFileName('a'.repeat(300)).length, 180);
  });
});

describe('扩展名与 MIME', () => {
  it('提取小写扩展名', () => {
    assert.equal(extensionOf('Photo.JPG'), '.jpg');
    assert.equal(extensionOf('no-ext'), '');
  });

  it('MIME 不合法时退回 octet-stream', () => {
    assert.equal(normalizeContentType('image/png'), 'image/png');
    assert.equal(normalizeContentType(''), 'application/octet-stream');
    assert.equal(normalizeContentType('not-a-mime'), 'application/octet-stream');
  });
});

describe('key 规则', () => {
  it('只接受业务前缀下、非元信息的 key', () => {
    assert.equal(isManagedKey('files/2026/12/abc.png'), true);
    assert.equal(isManagedKey('files/2026/12/abc.png.meta.json'), false);
    assert.equal(isManagedKey('other/abc.png'), false);
    assert.equal(isManagedKey('files/../abc.png'), false);
    assert.equal(isManagedKey('files\\abc.png'), false);
    assert.equal(isManagedKey(undefined), false);
  });

  it('key 由时间与 id 决定（可注入，便于测试）', () => {
    const key = createFileKey('图.PNG', {
      id: () => 'fixed-id',
      now: () => new Date('2026-12-01T00:00:00Z'),
    });
    assert.equal(key, 'files/2026/12/fixed-id.png');
    assert.equal(metaKeyOf(key), 'files/2026/12/fixed-id.png.meta.json');
    assert.equal(fallbackNameOf(key), 'fixed-id.png');
  });
});

describe('错误模型', () => {
  it('AppError 原样透传，未知错误收敛为 500 且不泄露内部信息', () => {
    const known = new AppError('INVALID_KEY', '坏 key', 400);
    assert.equal(toAppError(known), known);

    const unknown = toAppError(new Error('boom, secret=123'), 'LIST_FAILED');
    assert.equal(unknown.status, 500);
    assert.equal(unknown.code, 'LIST_FAILED');
    assert.equal(unknown.message, '服务暂时不可用，请稍后重试。');
  });
});

