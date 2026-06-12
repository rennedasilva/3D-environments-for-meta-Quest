# Avenida Paulista VR — Meta Quest 2

Ambiente 3D imersivo da **Avenida Paulista (São Paulo)** construído com
**WebXR / A-Frame**, otimizado para rodar direto no navegador do
**Meta Quest 2** — sem instalar nada no headset.

![WebXR](https://img.shields.io/badge/WebXR-A--Frame%201.5-blue)
![Quest 2](https://img.shields.io/badge/Meta%20Quest%202-72%20fps-green)

## O que tem na cena

Um trecho de ~520 m da avenida com seus marcos mais icônicos:

- **MASP** — o vão livre, os pilares e vigas vermelhas e o corpo de vidro suspenso
- **Parque Trianon** — mata densa, grade e mureta, em frente ao MASP
- **Conjunto Nacional** — o bloco modernista horizontal com letreiro no topo
- **Edifício FIESP** — a pirâmide trapezoidal
- **Torre da Gazeta** — com a antena vermelha e branca clássica do skyline
- **Casa das Rosas** — casarão eclético com jardim e cerca branca
- **Ciclovia verde** no canteiro central elevado, com os postes duplos de iluminação
- Calçadas largas com o **mosaico português** geométrico da Paulista
- Estação de metrô **Trianon-MASP**, bancas de jornal, abrigos de ônibus,
  semáforos, faixas de pedestres, placas "Av. Paulista", bancos e lixeiras
- **Tráfego animado**: carros e ônibus (com a faixa verde SPTrans) em mão dupla
- Pedestres low-poly nas calçadas e no vão livre do MASP

## Como usar no Meta Quest 2

A forma mais simples é publicar via **GitHub Pages**:

1. No GitHub, vá em **Settings → Pages** deste repositório.
2. Em *Source*, escolha a branch com este código e a pasta `/ (root)`. Salve.
3. No Quest 2, abra o **Meta Quest Browser** e acesse a URL gerada
   (`https://SEU_USUARIO.github.io/3D-environments-for-meta-Quest/`).
4. Toque no botão **VR** (canto inferior direito) e coloque o headset.

> WebXR exige **HTTPS** — o GitHub Pages já fornece isso automaticamente.

### Controles no Quest 2

| Controle | Ação |
|---|---|
| Analógico **esquerdo** | Andar (locomoção suave) |
| Analógico **direito** | Girar 45° (snap turn, confortável) |
| Movimento da cabeça | Olhar livremente |

### Testar no desktop

Qualquer servidor estático local funciona:

```bash
npx serve .          # ou: python3 -m http.server 8080
```

Abra `http://localhost:8080` — **WASD** anda, **mouse** (clique e arraste) olha.

### Alternativa: rede local com o Quest

Se o PC e o Quest estiverem na mesma rede, WebXR só funciona com HTTPS.
Use um túnel (ex.: `npx localtunnel --port 8080`) ou o **adb reverse**:

```bash
adb reverse tcp:8080 tcp:8080
# no navegador do Quest: http://localhost:8080
```

## Desempenho

Pensado para os 72 fps do Quest 2:

- Toda a geometria estática é **mesclada por material** → ~56 draw calls
- Apenas **~23 mil triângulos** na cena inteira
- Texturas **procedurais** pequenas (canvas 256 px) — zero downloads de assets
- `MeshLambertMaterial` (iluminação barata), sem sombras dinâmicas
- Neblina linear esconde o fim do mundo e reduz overdraw
- *Fixed foveated rendering* nível 2 ativado

## Estrutura

```
index.html       # cena A-Frame, iluminação, rig do jogador
js/paulista.js   # gerador procedural da cidade, tráfego e snap turn
```

A cidade é gerada com seed fixa — a avenida é sempre idêntica a cada visita.
