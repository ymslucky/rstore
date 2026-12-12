import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { FileItem } from '../lib/contracts';
import { filterFiles, kindFilterOf, sortFiles, summarizeFiles } from '../lib/utils/file-view';

const files: FileItem[] = [
  { key: 'a', name: '苹果图.png', size: 300, type: 'image/png', uploadedAt: 1 },
  { key: 'b', name: 'report.pdf', size: 100, type: 'application/pdf', uploadedAt: 3 },
  { key: 'c', name: 'note.txt', size: 200, type: 'text/plain', uploadedAt: 2 },
  { key: 'd', name: 'archive.zip', size: 50, type: 'application/zip', uploadedAt: 4 },
];

describe('文件筛选与排序', () => {
  it('按名称搜索（大小写不敏感）', () => {
    assert.deepEqual(
      filterFiles(files, { search: 'REPORT', kind: 'all' }).map((file) => file.key),
      ['b'],
    );
  });

  it('按类型筛选', () => {
    assert.deepEqual(
      filterFiles(files, { search: '', kind: 'image' }).map((file) => file.key),
      ['a'],
    );
    assert.equal(kindFilterOf(files[3]), 'other');
  });

  it('排序方式', () => {
    assert.deepEqual(sortFiles(files, 'recent').map((file) => file.key), ['d', 'b', 'c', 'a']);
    assert.deepEqual(sortFiles(files, 'oldest').map((file) => file.key), ['a', 'c', 'b', 'd']);
    assert.deepEqual(sortFiles(files, 'size').map((file) => file.key), ['a', 'c', 'b', 'd']);
    assert.equal(sortFiles(files, 'name')[0].name, files.slice().sort((l, r) => l.name.localeCompare(r.name, 'zh-CN'))[0].name);
  });

  it('汇总数量与总大小', () => {
    assert.deepEqual(summarizeFiles(files), { count: 4, bytes: 650 });
  });
});
