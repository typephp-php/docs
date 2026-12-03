---
title: "TypePHP Engineering Blog & Release Notes"
description: "Deep dives, performance benchmarks, case studies, and release notes on pure-PHP runtime type checking, reified generics, typestates, and Zend Engine optimization."
layout: doc
sidebar: false
aside: false
prev: false
next: false
---

<script setup>
import { computed } from 'vue'
import { useData } from 'vitepress'
import BlogFeed from '../../.vitepress/theme/components/BlogFeed.vue'

const { params } = useData()
const currentPage = computed(() => Math.max(2, Number(params.value?.page) || 2))
</script>

# TypePHP Blog & Engineering Insights (Page {{ currentPage }})

Articles, architecture deep-dives, release notes, and tutorials from the TypePHP team.

<BlogFeed :current-page="currentPage" />
