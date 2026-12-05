// Catálogo estático de componentes e armamentos do Metal Warriors.
// Mantido como script clássico para estar disponível antes da inicialização do jogo.
(function () {
  'use strict';
  window.MWCatalog = {
        heads: [
          { id: 'visor_tatico', name: 'Visor Tático', stage: 1 },
          { id: 'cupula_blindada', name: 'Cúpula Blindada', stage: 1 },
          { id: 'soldado_grego', name: 'Soldado Grego (Hoplita)', stage: 1 },
          { id: 'inseto_antenas', name: 'Inseto (Olhos Redondos & Antenas)', stage: 1 },
          { id: 'optica_dupla', name: 'Óptica Dupla', stage: 2 },
          { id: 'mini_carro', name: 'Mini Carro (Escala Piloto)', stage: 2 },
          { id: 'onibus_piloto', name: 'Ônibus (Escala Piloto)', stage: 2 },
          { id: 'gundam_vfin', name: 'Gundam V-Fin Clássico', stage: 2 },
          { id: 'gundam_striker', name: 'Gundam Striker / Aegis', stage: 3 },
          { id: 'daileon_tokusatsu', name: 'Daileon Tokusatsu (Brushed Metal)', stage: 2 },
          { id: 'chifres_amarelos', name: 'Olhos Amarelos & Chifres', stage: 2 }
        ],
        rightArms: [
          { id: 'metralhadora_laser', name: 'Metralhadora Laser', stage: 1, rate: 0.10, dmg: 3.75, speed: 19, spread: 0.02, pellets: 1, life: 1.35, color: '#38bdf8' },
          { id: 'espingarda_laser', name: 'Espingarda Laser (Curto Alcance)', stage: 2, rate: 0.65, dmg: 7.5, speed: 14.5, spread: 0.24, pellets: 5, life: 0.26, color: '#fb923c' },
          { id: 'repetidora_pulso', name: 'Repetidora de Pulso', stage: 3, rate: 0.22, dmg: 6.5, speed: 20, spread: 0.04, pellets: 2, life: 1.35, color: '#c084fc' }
        ],
        leftArms: [
          { id: 'sabre_plasma', name: 'Lâmina Ascendente de Plasma', stage: 1, cooldown: 0.95, dmg: 'Alto (85)', trade: 'Golpe de Baixo p/ Cima · Rastro', desc: 'Aplica golpe ascendente com rastro luminoso e alto dano, adaptado para bípede, aranha e tanque.' },
          { id: 'serra_circular_braco', name: 'Serra Circular (Braço Esquerdo)', stage: 1, cooldown: 1.05, dmg: 'Alto (92)', trade: 'Corte Descendente · Faíscas', desc: 'Motosserra/serra circular acoplada em golpe cortante descendente pesado com faíscas e alto dano.' },
          { id: 'clone_holografico', name: 'Arma de Clone Holográfico', stage: 1, cooldown: 8.5, dmg: '0 Dano (Distração)', trade: '5s · Atira · Estática em Tiros', desc: 'Gera clone holográfico semitransparente igual ao mech que atira com som e distrai IA comum por 5s.' },
          { id: 'arpao_tracao', name: 'Arpão de Tração (Verlet)', stage: 1, cooldown: 1.15, dmg: 'Tração Tática', trade: 'Corda Verlet · Sobe Bordas · Escala', desc: 'Dispara arpão com corda física Verlet, puxa na velocidade de andar e adapta por chassi, bordas e paredes.' },
          { id: 'soco_foguete', name: 'Arma de Soco Foguete', stage: 2, cooldown: 1.45, dmg: 'Alto (78)', trade: 'Punho Aleatório · Câmera · Pilotável', desc: 'Segure para lançar e pilotar o punho-foguete (broca, esfera, etc.) com câmera; soltar deixa descontrolado.' },
          { id: 'teletransporte_fase', name: 'Arma de Teletransporte (Phase Blink)', stage: 2, cooldown: 7.0, dmg: 'Reposicionamento', trade: '1s Carga · 4m · Seguro p/ Colisão', desc: 'Após 1s segurando, teletransporta ~4m na mira com partículas digitais, recuo anti-parede e delay de 0,15s.' },
          { id: 'vortice_refletor', name: 'Arma Vórtice Refletor', stage: 3, cooldown: 9.0, dmg: 'Explosão Coletada', trade: '3s Órbita · Detona e Espalha', desc: 'Cria vórtice gravitacional por 3s capturando projéteis próximos e detona espalhando munição em várias direções.' },
          { id: 'pet_cachorro', name: 'Arma de Pet-Cachorro', stage: 2, cooldown: 60.0, dmg: '10 HP / Empurrão', trade: '100 HP · Maior · Segue/Pula/TP', desc: 'Evoca cachorro robô 3D maior e reforçado (100 HP, 10 de dano) que empurra inimigos, pula obstáculos e teletransporta.' },
          { id: 'pet_dino', name: 'Arma de Pet-Dino (T-Rex)', stage: 3, cooldown: 60.0, dmg: '10 HP / Cabeçada', trade: '160 HP · Espinhos · Segue/Pula/TP', desc: 'Evoca T-Rex robô 3D detalhado com espinhos e focinho blindado (160 HP, 10 de dano) que empurra inimigos e teletransporta.' },
          { id: 'pet_drone', name: 'Arma de Pet-Drone', stage: 3, cooldown: 60.0, dmg: '10 HP (Laser Curto)', trade: '300 HP · Laser Curto · Olho de Time', desc: 'Evoca drone esférico preto com olho do time (300 HP) que atira laser a curta distância causando 10 de HP.' },
          { id: 'granada_quicavel', name: 'Lança-Granadas Quicáveis', stage: 1, cooldown: 1.45, dmg: 'Alto (58)', trade: '3 Quiques · Dano Elevado', desc: 'Granadas quicam 3 vezes em pisos e paredes antes de detonar em área com dano elevado.' },
          { id: 'plantar_mina_terrestre', name: 'Plantador de Mina Terrestre (Máx 3)', stage: 1, cooldown: 0.9, dmg: 'Alto (85)', trade: '3s Plantio · Máx 3', desc: 'Leva 3s para plantar (máx 3; a 4ª substitui a 1ª) e dá 3s para afastar antes de armar.' },
          { id: 'disparar_mina_aerea', name: 'Lançador de Mina Aérea Curta Distância', stage: 1, cooldown: 1.2, dmg: 'Médio-Alto (62)', trade: '3s Armar · Máx 3', desc: 'Dispara mina aérea a curta distância (máx 3; a 4ª substitui a 1ª) que leva 3s para armar.' },
          { id: 'laser_quicavel', name: 'Laser Quicável', stage: 2, cooldown: 0.95, dmg: 'Médio (42)', trade: 'Ricochete em Linha Perfeita', desc: 'Linha transparente que reflete em paredes/teto em linha perfeita e pode atingir quem atirou ao voltar.' },
          { id: 'lanca_foguetes', name: 'Lança-Foguetes', stage: 2, cooldown: 1.85, dmg: 'Alto (82)', trade: 'Esfera Flamejante / Auto-Dano', desc: 'Esfera 3D e flamejante que explode ao tocar, causando dano em área inclusive muito perto de quem atirou.' },
          { id: 'lanca_chamas', name: 'Lança-Chamas', stage: 3, cooldown: 0.08, dmg: 'Alto Contínuo', trade: 'Carga / Curto Alcance', desc: 'Efeito de fogo realista ininterrupto a curta distância causando grande dano até acabar a carga.' },
          { id: 'emp_curto', name: 'EMP de Curto Alcance', stage: 3, cooldown: 2.2, dmg: 'Médio (45)', trade: 'Círculo · Paralisia 2s', desc: 'Círculo que se amplia; alvos atingidos ficam paralisados por 2s com efeitos de eletricidade e dano médio.' },
          { id: 'arma_choque', name: 'Arma de Choque', stage: 4, cooldown: 1.25, dmg: 'Baixo (18)', trade: 'Raio Médio · Paralisia 2s', desc: 'Dispara raio de choque a média distância na direção apontada, paralisando por 2s com eletricidade.' },
          { id: 'lancador_acido', name: 'Lançador de Ácido', stage: 4, cooldown: 1.35, dmg: 'Alto (56)', trade: 'Bolhas Ácidas · Dano Elevado', desc: 'Espirra muitas bolhas ácidas no local ou no inimigo atingido, causando dano ácido elevado.' },
          { id: 'raio_paralisante', name: 'Raio Paralisante (4s)', stage: 2, cooldown: 1.6, dmg: '0 Dano', trade: 'Estaca · Paralisia 4s', desc: 'Tiro longo e pontudo como uma estaca que paralisa o alvo por 4 segundos sem causar nenhum dano.' },
          { id: 'lanca_missil', name: 'Lança-Míssil Teleguiado', stage: 2, cooldown: 1.75, dmg: 'Médio-Alto (54)', trade: 'Curvas · Interceptável', desc: 'Míssil que persegue o oponente fazendo curvas; pode ser destruído por tiros adversários.' },
          { id: 'arma_som', name: 'Arma de Som', stage: 2, cooldown: 1.2, dmg: 'Empurrão (14)', trade: 'Desfoque · Repulsão', desc: 'Onda sonora direcional na frente da mira que desfoca o local e empurra alvos para trás.' },
          { id: 'arma_bombas', name: 'Arma de Bombas', stage: 2, cooldown: 1.35, dmg: 'Médio-Alto (52)', trade: '3 Quiques · Máx 4 Ativas', desc: 'Esferas piscando que quicam 3x e duram 10s (máx 4 simultâneas para evitar travamentos).' },
          { id: 'absorcao_energia', name: 'Arma de Absorção de Energia', stage: 3, cooldown: 15.0, dmg: '75 Absorção / +25 Cura', trade: 'Recarga 15s · Atravessa Cenário', desc: 'Esfera transparente que amplia ao tocar alvo, absorve 75 de HP, retorna atravessando cenário e cura +25 HP.' },
          { id: 'lanca_oleo', name: 'Lança Óleo', stage: 2, cooldown: 1.15, dmg: 'Inversão / Escorrega', trade: '10s no Chão · Todos Incluindo Autor', desc: 'Dispara óleo a média distância; quem pisa (inclusive quem atirou) escorrega e inverte mira e tiro por 10s.' },
          { id: 'lanca_serra', name: 'Lança Serra', stage: 2, cooldown: 1.2, dmg: 'Médio-Alto (55)', trade: 'Curto Alcance · Faíscas · Retorno', desc: 'Serra circular a curta distância com faíscas em tudo que toca e retorna ao braço quicando se necessário.' },
          { id: 'lanca_estacas', name: 'Lança Estacas', stage: 3, cooldown: 0.25, dmg: 'Médio-Alto (52)', trade: 'Até 5 Segurando · Pausa p/ Recarga', desc: 'Dispara até 5 estacas em sequência segurando o tiro; recarrega apenas quando não estiver atirando com o braço esquerdo.' },
          { id: 'micro_buraco_negro', name: 'Micro Buraco Negro', stage: 4, cooldown: 30.0, dmg: '150 Dano (Toque)', trade: 'Recarga 30s · Até 15s Segurando', desc: 'Expande um micro buraco negro a média distância que puxa alvos (exceto tanque e grandes) enquanto o tiro esquerdo é segurado.' }
        ],
        drills: [
          { id: 'helicoidal', name: 'Broca Helicoidal Padrão', stage: 1, spinSpeed: 34, diveSpeed: 18.5, dmg: 100 },
          { id: 'serrilhada', name: 'Broca Serrilhada / Dentada', stage: 2, spinSpeed: 38, diveSpeed: 19.5, dmg: 100 },
          { id: 'conica', name: 'Broca Cônica Perfurante', stage: 3, spinSpeed: 40, diveSpeed: 20.5, dmg: 100 },
          { id: 'duplo_passo', name: 'Broca Duplo Passo / Turbina', stage: 4, spinSpeed: 44, diveSpeed: 21.5, dmg: 100 },
          { id: 'down_saw', name: 'Motosserra Apontada para Baixo (Down-Saw)', stage: 1, spinSpeed: 42, diveSpeed: 19.0, dmg: 100 },
          { id: 'down_circular_saw', name: 'Serra Circular Apontada para Baixo', stage: 1, spinSpeed: 36, diveSpeed: 22.0, dmg: 100 },
          { id: 'under_claw', name: 'Garra / Pinça Inferior (Under-Claw)', stage: 2, spinSpeed: 24, diveSpeed: 18.0, dmg: 100 }
        ]
      };
})();
