(function (global) {
  'use strict';

  const LiveArena = (global.LiveArena = global.LiveArena || {});

  const SHIRT_COLORS = [
    '#fb7185', '#38bdf8', '#4ade80', '#fbbf24',
    '#c084fc', '#fb923c', '#2dd4bf', '#f472b6',
    '#a3e635', '#60a5fa'
  ];

  const HAIR_COLORS = ['#1e1b4b', '#451a03', '#27272a', '#78350f'];

  const GIFTS = {
    rose: {
      key: 'rose',
      label: 'Dép Khóa Mục Tiêu',
      icon: '🌹',
      coins: 1,
      score: 30,
      aliases: ['rose', 'hoa hong', 'bong hong', 'flower', 'heart me', 'gg']
    },
    tiktok: {
      key: 'tiktok',
      label: 'Nón Lá VIP',
      icon: '🎵',
      coins: 5,
      score: 70,
      aliases: ['tiktok', 'finger heart', 'ice cream', 'kem', 'ngon tay']
    },
    lollipop: {
      key: 'lollipop',
      label: 'Bẫy 5 Vỏ Chuối',
      icon: '🍭',
      coins: 10,
      score: 120,
      aliases: ['lollipop', 'keo mut', 'rosa', 'panda', 'gau truc', 'love you', 'friendship']
    },
    perfume: {
      key: 'perfume',
      label: 'Gió Lốc Rung Cây',
      icon: '🧴',
      coins: 20,
      score: 180,
      aliases: ['perfume', 'nuoc hoa', 'coffee', 'ca phe', 'doughnut', 'cake', 'banh']
    },
    donut: {
      key: 'donut',
      label: 'Chó Mực Rượt Top 1',
      icon: '🧋',
      coins: 30,
      score: 250,
      aliases: ['donut', 'tra sua', 'cornet', 'hat', 'sunglasses', 'kinh ram']
    },
    bouquet: {
      key: 'bouquet',
      label: 'Khổng Lồ Giáp Lửa',
      icon: '💐',
      coins: 50,
      score: 380,
      aliases: ['bouquet', 'bo hoa', 'origami', 'crown', 'vuong mien', 'boxing', 'cap']
    },
    lantern: {
      key: 'lantern',
      label: 'Đại Náo 3 Chó Mực',
      icon: '🏮',
      coins: 100,
      score: 600,
      aliases: ['lantern', 'den long', 'hand heart', 'tim tay', 'confetti', 'swan', 'fireworks', 'phao hoa']
    },
    moto: {
      key: 'moto',
      label: 'Mưa 10 Dép Vàng',
      icon: '🏍️',
      coins: 200,
      score: 1000,
      aliases: ['moto', 'motorcycle', 'xe may', 'gold', 'boxing gloves', 'corgi', 'whale']
    },
    dragon: {
      key: 'dragon',
      label: 'Đại Gia Mua Đứt Vườn',
      icon: '🐉',
      coins: 500,
      score: 2000,
      aliases: ['dragon', 'long than', 'lion', 'su tu', 'universe', 'vu tru', 'castle', 'galaxy', 'phoenix']
    }
  };

  const DEMO_USERS = [
    '@be_bo_hn', '@khoa_sg_99', '@linh_xinh_2k5', '@ty_can_tho',
    '@nam_tay_ninh', '@vy_da_nang', '@tuan_nha_trang', '@meow_hai_phong',
    '@dat_bac_ninh', '@thao_hue', '@phuc_ben_tre', '@cu_te_2k8',
    '@minh_binh_duong', '@ngoc_vung_tau', '@long_dong_nai', '@anh_hai_mientay',
    '@nhi_da_lat', '@kiet_long_an', '@hang_nghe_an', '@huy_thanh_hoa',
    '@bao_quang_ninh', '@trang_nam_dinh'
  ];

  const DEMO_CHATS = {
    throw: [
      'Ném dép lên cành cao đi!',
      '1 chiếc dép tổ ong tới nè',
      'Hái phụ tui với anh em ơi',
      'Rung cây mạnh lên nào!'
    ],
    trip: [
      'Gạt giò thằng bên cạnh haha',
      'Nằm xuống đi bạn ơi!',
      'Chạy đi đâu cho thoát',
      'Gạt nhẹ cái nè lêu lêu'
    ],
    escape: [
      'Ôm xoài chạy lẹ về rào!',
      'Cất giỏ gấp không rơi hết',
      'Tui về trước đây bái bai'
    ],
    call: [
      'Chú Bảy ơi có đứa rung cây!',
      'La lên gọi Chú Bảy ra đi!',
      'Chó Mực ơi ra chơi với bạn nè'
    ],
    banter: [
      'Xoài chín thơm quá đi!',
      'Ai làm rớt dép kia kìa',
      'Vườn này vui xỉu luôn',
      'Cho tui xin 1 quả mang về',
      'Đừng gạt tui mà huhu'
    ]
  };

  const DEFAULTS = {
    logicalWidth: 540,
    logicalHeight: 960,
    roundDuration: 180,
    maxKids: 45,
    feverWindowSec: 40,
    voice: 'vi-VN-HoaiMyNeural',
    voiceVolume: 0.9,
    sfxVolume: 0.65
  };

  LiveArena.Config = {
    SHIRT_COLORS,
    HAIR_COLORS,
    GIFTS,
    DEMO_USERS,
    DEMO_CHATS,
    DEFAULTS
  };
})(window);
