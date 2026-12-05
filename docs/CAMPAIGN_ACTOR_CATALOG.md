# Catálogo de atores da campanha

O módulo `src/campaign/actor-catalog.js` valida referências usadas pelos atores colocados na ferramenta de calibração.

- Mechs: reconhece os chassis existentes (biped, spider, tank e flyer), exige loadout resolvido e valida todas as peças contra `MWCatalog` e as regras de `MWLoadouts`.
- Inimigos: somente definições explicitamente fornecidas em `enemyDefinitions` são aceitas. Não há inimigos fictícios registrados por padrão; o catálogo será conectado ao futuro editor de inimigos.
- Recompensas: `campaign-hidden-part` usa o gerador real `MWCampaignRewards`, produzindo uma peça aleatória do catálogo com raridade configurada. Outros IDs precisam de definição explícita.
- Checkpoints e saídas não exigem definição externa.

A validação não cria modelos 3D nem presume loadouts ausentes. Para resolver um mech sem loadout embutido, o integrador deve fornecer `resolveMechLoadout` ligado a uma configuração real. Os testes cobrem referências inexistentes, peças inválidas e recompensas reais.

Este módulo prepara a integração dos IDs; ainda não registra inimigos nem publica mapas de campanha.
