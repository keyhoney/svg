import type { DiagramSpec } from './schema.ts';

export interface DiagramPreset {
  id: string;
  category: '1차 기본 도형' | '2차 원·다각형' | '3차 좌표·함수';
  title: string;
  prompt: string;
  spec: DiagramSpec;
}

export const DIAGRAM_PRESETS: DiagramPreset[] = [
  {
    id: 'inscribed-equilateral',
    category: '1차 기본 도형',
    title: '원에 내접하는 정삼각형',
    prompt: '원의 중심 O를 그리고 반지름 5인 원에 내접하는 정삼각형 ABC를 그려줘',
    spec: {
      type: 'geometry',
      title: '반지름 5인 원과 내접 정삼각형 ABC',
      summary: '중심 O(0, 0), 반지름 r = 5인 원 위에 세 꼭짓점 A, B, C가 120° 간격으로 내접합니다.',
      objects: [
        {
          id: 'c1',
          shape: 'circle',
          center: [0, 0],
          radius: 5,
          label: 'O',
          showRadius: true,
          color: 'primary',
        },
        {
          id: 't1',
          shape: 'equilateral_triangle',
          inscribed_in: 'c1',
          vertices: ['A', 'B', 'C'],
          color: 'emerald',
          fill: true,
        },
      ],
    },
  },
  {
    id: 'square-diagonals',
    category: '1차 기본 도형',
    title: '정사각형과 대각선',
    prompt: '한 변의 길이가 8인 정사각형 ABCD와 두 대각선을 그려줘',
    spec: {
      type: 'geometry',
      title: '한 변 8인 정사각형 ABCD와 대각선',
      summary: '네 변의 길이가 8이고 네 내각이 직각인 정사각형에 두 대각선 AC, BD를 함께 배치했습니다.',
      objects: [
        {
          id: 'sq1',
          shape: 'square',
          side: 8,
          center: [0, 0],
          vertices: ['A', 'B', 'C', 'D'],
          diagonals: true,
          color: 'primary',
          fill: true,
        },
      ],
    },
  },
  {
    id: 'right-triangle-circle',
    category: '2차 원·다각형',
    title: '직각삼각형 (3-4-5)',
    prompt: '세 변의 길이가 3, 4, 5인 직각삼각형 ABC를 그려줘',
    spec: {
      type: 'geometry',
      title: '세 변이 3, 4, 5인 직각삼각형 ABC',
      summary: '피타고라스 삼중수 (3, 4, 5)를 만족하는 직각삼각형으로 꼭짓점 B에 직각 기호를 표시합니다.',
      objects: [
        {
          id: 'rt1',
          shape: 'triangle',
          sides: [4, 5, 3],
          vertices: ['A', 'B', 'C'],
          rightAngle: true,
          color: 'emerald',
          fill: true,
        },
      ],
    },
  },
  {
    id: 'sector-and-tangent',
    category: '2차 원·다각형',
    title: '원, 현, 접선 구성',
    prompt: '반지름 6인 원 O 위에 현 PQ와 45도 위치의 접선을 그려줘',
    spec: {
      type: 'geometry',
      title: '원 O 위의 현 PQ와 접선 T',
      summary: '원주 위 두 점을 잇는 현 PQ와 접촉점 T에서 반지름과 수직으로 만나는 접선을 나타냅니다.',
      objects: [
        {
          id: 'c1',
          shape: 'circle',
          center: [0, 0],
          radius: 6,
          label: 'O',
          showRadius: false,
          color: 'primary',
        },
        {
          id: 'ch1',
          shape: 'chord',
          circleId: 'c1',
          startAngle: 125,
          endAngle: 215,
          endpoints: ['P', 'Q'],
          color: 'rose',
        },
        {
          id: 'tg1',
          shape: 'tangent',
          circleId: 'c1',
          angle: 35,
          pointLabel: 'T',
          color: 'amber',
        },
      ],
    },
  },
  {
    id: 'sector-60',
    category: '2차 원·다각형',
    title: '중심각 75° 부채꼴',
    prompt: '반지름이 6이고 중심각이 75도인 부채꼴 O를 그려줘',
    spec: {
      type: 'geometry',
      title: '반지름 6, 중심각 75° 부채꼴',
      summary: '중심 O에서 시작해 15°부터 90°까지 펼쳐진 부채꼴과 중심각 표기를 보여줍니다.',
      objects: [
        {
          id: 'sec1',
          shape: 'sector',
          center: [0, 0],
          radius: 6,
          startAngle: 15,
          endAngle: 90,
          label: 'O',
          color: 'accent',
        },
      ],
    },
  },
  {
    id: 'parabola-and-vector',
    category: '3차 좌표·함수',
    title: '이차함수와 벡터',
    prompt: '좌표평면 위에 y = 0.5*x^2 - 2 그래프와 원점에서 (3, 4)로 향하는 벡터를 그려줘',
    spec: {
      type: 'geometry',
      title: '좌표평면 위 이차함수와 벡터',
      summary: 'x ∈ [-4, 4] 구간의 포물선 y = 0.5x² - 2와 위치벡터 v(3, 4)를 좌표평면에 함께 그렸습니다.',
      showAxes: true,
      showGrid: true,
      objects: [
        {
          id: 'cp1',
          shape: 'coordinate_plane',
          xRange: [-5, 5],
          yRange: [-4, 6],
        },
        {
          id: 'fg1',
          shape: 'function_graph',
          expression: '0.5*x^2 - 2',
          domain: [-4, 4],
          label: 'y = 0.5x² - 2',
          color: 'primary',
        },
        {
          id: 'v1',
          shape: 'vector',
          from: [0, 0],
          to: [3, 4],
          label: 'v(3, 4)',
          color: 'rose',
        },
      ],
    },
  },
];
