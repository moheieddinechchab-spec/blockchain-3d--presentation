# Speaker Notes and Script

**Presentation:** How a Blockchain Transaction Is Verified and Added to the Chain
**Subtitle:** From Transaction to Blockchain
**Date:** December 8, 2026
**Target time:** about 9 to 10 minutes (about 1,350 spoken words at a calm pace)

| Speaker | Slides | Topic | Time |
|---|---|---|---|
| Speaker 1 | 1, 2 | Introduction, what is blockchain | ~1:45 |
| Speaker 2 | 3, 4, 5 | Transaction start, signature, verification | ~3:00 |
| Speaker 3 | 6, 7, 8 | Block creation, consensus, acceptance | ~3:15 |
| Speaker 4 | 9, 10, 11 | Adding the block, growth, conclusion | ~2:30 |

**Tips:** Speak slowly. Pause after each key word on the slide. Press Space or the right arrow to move on. Wait one second after a slide change: the text appears after the 3D camera arrives. Click the names on slide 1 to type the real student names (they are saved in the browser).

---

## SPEAKER 1 — Introduction

### Slide 1 — Introduction (about 45 seconds)

Good morning, everyone, and thank you for coming. Today we want to answer one question: how is a blockchain transaction verified and added to the chain?

My name is [NAME 1]. With me are [NAME 2], [NAME 3] and [NAME 4].

We will follow one payment from the beginning to the end. First, I will explain what a blockchain is. Then [NAME 2] will show how a transaction is created and checked. After that, [NAME 3] will explain how a block is made and accepted. Finally, [NAME 4] will show how the block joins the chain. Let's start.

### Slide 2 — What is blockchain? (about 60 seconds)

So, what is a blockchain? Think of a notebook where we write down every payment. In a blockchain, this notebook is digital. We call it a ledger.

But there is one big difference. The ledger is not kept by one bank or one company. It is shared by many computers. We call these computers nodes. Each node keeps a copy of the ledger. This is what "decentralized" means.

The data is stored in blocks. A block is a group of records. The blocks are connected, one after another, like links in a chain.

And cryptography protects the information. It helps us to check who made a transaction, and to see if the data was changed. Bitcoin and Ethereum are two famous examples.

Now, let's see how a payment starts. [NAME 2], please.

---

## SPEAKER 2 — Transaction Verification

### Slide 3 — Transaction initiation (about 50 seconds)

Thank you, [NAME 1]. Let's use a simple story. Alice wants to send some cryptocurrency to Bob.

She opens her wallet app and chooses the amount. The wallet then creates a transaction. A transaction is a message that says: this person wants to send this amount to that person.

It contains the payment information the network needs. For example: who is paying, who is receiving, and how much. The exact fields depend on the blockchain, but the idea is the same.

At this moment, nothing is final. The transaction is only a request.

### Slide 4 — Digital signature and broadcasting (about 65 seconds)

Now Alice must prove that the request really comes from her. She uses her private key. This is a secret code that only she should know.

With the private key, her wallet creates a digital signature for this transaction. It is like a handwritten signature, but much safer. Everyone can check it with Alice's public key, but nobody can create it without her private key. Alice never shares the private key.

After signing, the wallet broadcasts the transaction. This means it sends the transaction to some nodes, and these nodes send it to other nodes. In a few seconds, the message spreads through the network.

### Slide 5 — Transaction verification (about 65 seconds)

Now the nodes must check the transaction. Every node does this by itself.

First, they check the digital signature. Is it valid? Second, they verify the transaction rules. Is the format correct? Third, they check that the funds can be spent. Does Alice really have this money, and has she already spent it?

If the answer is yes, the transaction is accepted and waits for the next step. If something is wrong, the transaction is rejected. You can see both results on the screen: the valid transaction goes through, and the invalid one is stopped.

So nobody has to trust Alice. The network checks for itself. [NAME 3] will now explain what happens to valid transactions.

---

## SPEAKER 3 — Block Creation and Acceptance

### Slide 6 — Block creation (about 60 seconds)

Thank you, [NAME 2]. Valid transactions wait on the nodes. Now a participant in the network, for example a miner or a validator, collects some of them and puts them together in a candidate block. A candidate block is a block that is not accepted yet.

The block also has a header with important data. In our example you can see three fields: the previous block hash, a timestamp, and the Merkle root. The previous block hash links the new block to the old one. The timestamp shows the time. The Merkle root is one hash that summarizes all the transactions in the block.

Please remember: this is only an example. Each blockchain protocol defines its own block structure.

### Slide 7 — Consensus mechanism (about 80 seconds)

But now there is a question. Many computers want to add the next block, so who decides? The answer is a consensus mechanism. It is a set of rules that helps all nodes to agree.

Let's look at two main types. On the left, you see Proof of Work. Miners compete to solve a cryptographic puzzle. They try many numbers again and again, until they find a valid result. The puzzle is hard to solve, but easy for others to check. Bitcoin uses Proof of Work.

On the right, you see Proof of Stake. Here, validators lock some cryptocurrency as a stake. The protocol selects a validator to propose the next block, and other validators check it. Ethereum uses Proof of Stake. It changed from Proof of Work to Proof of Stake in 2022.

So both ways help the network to agree, but they use different resources: computing power in one case, and staked coins in the other.

### Slide 8 — Block validation and acceptance (about 60 seconds)

Now the proposed block goes to the whole network. This happens in four stages, and you can follow them on the screen.

Stage one: the block is broadcast to the nodes. Stage two: the nodes do a rules check. They test the block and the transactions inside it. Stage three: the consensus mechanism helps to decide if the block is accepted. Stage four: the result. If everything is correct, the network accepts the block. If not, the block is rejected and it is not added.

Please remember that different blockchains can use different consensus and finality processes. Now [NAME 4] will show what happens after acceptance.

---

## SPEAKER 4 — Adding the Block and Conclusion

### Slide 9 — Adding the block to the chain (about 65 seconds)

Thank you, [NAME 3]. Now the accepted block is added to the chain. It is connected to the previous block. This connection uses the previous block hash. A hash is like a digital fingerprint of data. If the data changes, even a little, the fingerprint changes completely.

Look at the screen: the new block receives the hash of the block before it. Because every block contains the fingerprint of the one before, they all depend on each other. If someone tries to change an old block, its hash changes, the link breaks, and the network can see the problem. This is how cryptographic links help to protect the history of the chain.

And now, Alice's payment is part of the ledger. Bob can see it.

### Slide 10 — The blockchain grows (about 45 seconds)

The story does not end here. New transactions arrive all the time, and new blocks are added. In Bitcoin, a new block comes about every ten minutes on average. In Ethereum, a new block slot comes every twelve seconds.

The blocks make a chronological record: first, second, third, and so on. Each block connects to the earlier blocks. And the network keeps many copies of the ledger, so there is no single copy to attack. As time goes by, the blockchain keeps growing.

### Slide 11 — Conclusion (about 60 seconds)

Let's finish with a short summary. A transaction is created and signed by the sender. It is broadcast and verified by the nodes. Valid transactions are grouped into a block. The network uses a consensus mechanism to accept the block. Then the block is added to the chain.

This gives blockchain its power: security, because of cryptography; transparency, because the records are shared; and decentralization, because no single party controls the network.

To finish: trust is built through cryptography, consensus and decentralization.

Thank you for your attention. We are happy to answer your questions.

---

## Possible questions (short answers)

- **Can someone change an old block?** It is very hard. The block's hash would change, the links to later blocks would break, and the other nodes would reject the change.
- **What is the difference between PoW and PoS?** PoW uses computing power and energy to win the right to add a block. PoS uses staked cryptocurrency, so validators have money at risk.
- **Is every blockchain the same?** No. Block structure, consensus and finality differ between blockchains. We used Bitcoin and Ethereum as examples.
- **What is a Merkle root?** One hash that summarizes all the transactions in a block, built by hashing transactions in pairs.

*Full references: see `references.md`.*
