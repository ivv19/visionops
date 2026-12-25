import { publicAsset } from './publicAsset';
import { trialTasks } from './trialTasks';
const trialDirectory = 'demo/field-cases/';

export const trialCases = {
  warehouse: {
    title: '夜间仓储',
    task: '核对门口和通道中的关键细节，找出需要补拍的照片。',
    thumbnail: publicAsset('demo/warehouse-original.png'),
    kind: '合成场景',
  },
  equipment: {
    title: '设备铭牌与仪表',
    task: '检查铭牌内容和仪表读数是否清楚。',
    thumbnail: publicAsset(trialDirectory + 'equipment-01.webp'),
    kind: '开放图库',
  },
  infrastructure: {
    title: '户外设施巡检',
    task: '核对设施外观，判断照片是否能支持后续复核。',
    thumbnail: publicAsset(trialDirectory + 'infrastructure-01.webp'),
    kind: '开放图库',
  },
  masonry: {
    title: '砌体外观验收',
    task: '核对砖面细节、墙段位置和裂缝照片中的比例尺。',
    thumbnail: publicAsset(trialDirectory + 'masonry-03.jpg'),
    kind: '开放图库',
  },
} as const;

export type TrialCase = keyof typeof trialCases;

export type TrialSource = {
  file: string;
  name: string;
  title: string;
  credit: string;
  license: string;
  licenseUrl: string;
  sourceUrl: string;
  changes: string;
};

const warehouse = [
  ['warehouse-original.png', '仓库夜间入口.png'],
  ['depth-aisle.webp', '仓库通道.webp'],
  ['lowlight-dock.webp', '夜间装卸区.webp'],
] as const;

async function fetchTrialFile(url: string, name: string, signal: AbortSignal) {
  const response = await fetch(publicAsset(url), { signal });
  if (!response.ok) throw new Error('样例照片暂时无法读取，请重试。');
  const blob = await response.blob();
  return new File([blob], name, { type: blob.type });
}

export async function loadTrial(id: TrialCase, signal: AbortSignal) {
  if (id === 'warehouse') {
    return Promise.all(
      warehouse.map(async ([path, name]) => ({
        task: trialTasks[path],
        file: await fetchTrialFile(`demo/${path}`, name, signal),
      })),
    );
  }

  const response = await fetch(publicAsset(trialDirectory + 'sources.json'), {
    signal,
  });
  if (!response.ok) throw new Error('样例目录暂时无法读取，请重试。');
  const catalog: Record<string, TrialSource[]> = await response.json();
  const sources = catalog[id];
  if (!Array.isArray(sources) || !sources.length)
    throw new Error('样例目录没有这一组照片。');

  return Promise.all(
    sources.map(async (source) => ({
      task: trialTasks[source.file],
      file: await fetchTrialFile(
        `${trialDirectory}${source.file}`,
        source.name,
        signal,
      ),
      source,
    })),
  );
}
